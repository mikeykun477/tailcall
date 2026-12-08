//! TailCall — binary prediction markets on long-tail Solana tokens.
//!
//! Anyone can create a market on a measurable binary question of the form:
//! "Will token X be up at least `threshold_bps` basis points versus its
//! reference price by `deadline`?" Bettors stake devnet SOL on YES or NO
//! into a per-market vault PDA. After the deadline anyone may settle the
//! market with a Pyth price update whose `publish_time` falls inside the
//! settlement window `[deadline, deadline + SETTLE_WINDOW_SECS]`. Winners
//! split the whole pool pro-rata to their winning stake (parimutuel).
//! If nobody bet on the winning side, every bettor is refunded in full
//! so funds can never be locked.
//!
//! Settlement price semantics (important):
//! The authoritative freshness check is the *explicit* `publish_time`
//! window check against the market deadline, NOT "age versus the current
//! clock". This allows a late settle call to use a historical Pyth update
//! (e.g. fetched from Hermes at the deadline timestamp) whose
//! `publish_time` is inside the window even when the wall clock has moved
//! far past it. We still require a fully verified (`VerificationLevel::
//! Full`) `PriceUpdateV2` account from the Pyth Solana Receiver program
//! whose feed id matches the market, and we read the price through
//! `get_price_unchecked` (feed-id check) plus our own window check.

use anchor_lang::prelude::*;
use anchor_lang::system_program;
use pyth_solana_receiver_sdk::price_update::{PriceUpdateV2, VerificationLevel};

declare_id!("2wx2Bi213GpfECSDFh1tY7kvsPTPHX9c7W2Wf52EnUFu");

/// Maximum byte length of a market question.
pub const MAX_QUESTION_LEN: usize = 200;
/// Settlement window: a Pyth update is accepted for settlement when its
/// `publish_time` is in `[deadline, deadline + SETTLE_WINDOW_SECS]`.
pub const SETTLE_WINDOW_SECS: i64 = 3600;
/// Basis-points denominator.
pub const BPS_DENOMINATOR: i128 = 10_000;
/// Accepted threshold range in basis points (-100% ..= +10000%).
pub const MIN_THRESHOLD_BPS: i32 = -10_000;
pub const MAX_THRESHOLD_BPS: i32 = 1_000_000;
/// Price exponents outside this range are rejected (Pyth exponents are
/// small negatives in practice; this bound keeps i128 scaling safe).
pub const MAX_EXPONENT_ABS: i32 = 30;

#[program]
pub mod tailcall {
    use super::*;

    /// Create a new binary market. `start_price`/`start_exponent` are the
    /// reference price at creation time (price = start_price * 10^exp),
    /// typically read from Pyth by the client. `pyth_feed_id` is the
    /// 32-byte Pyth feed id of the token's price feed.
    pub fn create_market(
        ctx: Context<CreateMarket>,
        market_id: u64,
        question: String,
        token_mint: Pubkey,
        threshold_bps: i32,
        start_price: i128,
        start_exponent: i32,
        deadline: i64,
        pyth_feed_id: [u8; 32],
    ) -> Result<()> {
        require!(
            !question.is_empty() && question.len() <= MAX_QUESTION_LEN,
            TailCallError::InvalidQuestion
        );
        require!(start_price > 0, TailCallError::InvalidStartPrice);
        require!(
            start_exponent.abs() <= MAX_EXPONENT_ABS,
            TailCallError::InvalidExponent
        );
        require!(
            (MIN_THRESHOLD_BPS..=MAX_THRESHOLD_BPS).contains(&threshold_bps),
            TailCallError::InvalidThreshold
        );
        let now = Clock::get()?.unix_timestamp;
        require!(deadline > now, TailCallError::InvalidDeadline);

        let market = &mut ctx.accounts.market;
        market.creator = ctx.accounts.creator.key();
        market.token_mint = token_mint;
        market.question = question.clone();
        market.threshold_bps = threshold_bps;
        market.start_price = start_price;
        market.start_exponent = start_exponent;
        market.deadline = deadline;
        market.pyth_feed_id = pyth_feed_id;
        market.pool_yes = 0;
        market.pool_no = 0;
        market.total_claimed = 0;
        market.status = MarketStatus::Open;
        market.outcome = None;
        market.market_id = market_id;
        market.created_at = now;
        market.settle_price = 0;
        market.settle_exponent = 0;
        market.settle_publish_time = 0;
        market.bump = ctx.bumps.market;
        market.vault_bump = ctx.bumps.vault;

        emit!(MarketCreated {
            market: market.key(),
            creator: market.creator,
            token_mint,
            threshold_bps,
            start_price,
            start_exponent,
            deadline,
            pyth_feed_id,
            question,
        });
        Ok(())
    }

    /// Stake `amount` lamports of SOL on `side`. Funds move into the
    /// market vault PDA. Bets are only accepted while the market is open
    /// and strictly before the deadline.
    pub fn place_bet(ctx: Context<PlaceBet>, side: Side, amount: u64) -> Result<()> {
        require!(amount > 0, TailCallError::InvalidAmount);
        let market = &mut ctx.accounts.market;
        require!(market.status == MarketStatus::Open, TailCallError::MarketNotOpen);
        let now = Clock::get()?.unix_timestamp;
        require!(now < market.deadline, TailCallError::BettingClosed);

        // Move the stake into the vault.
        system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                system_program::Transfer {
                    from: ctx.accounts.bettor.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                },
            ),
            amount,
        )?;

        let position = &mut ctx.accounts.position;
        if position.market == Pubkey::default() {
            position.market = market.key();
            position.user = ctx.accounts.bettor.key();
            position.yes_amount = 0;
            position.no_amount = 0;
            position.claimed = false;
            position.bump = ctx.bumps.position;
        }
        match side {
            Side::Yes => {
                position.yes_amount = position
                    .yes_amount
                    .checked_add(amount)
                    .ok_or(TailCallError::MathOverflow)?;
                market.pool_yes = market
                    .pool_yes
                    .checked_add(amount)
                    .ok_or(TailCallError::MathOverflow)?;
            }
            Side::No => {
                position.no_amount = position
                    .no_amount
                    .checked_add(amount)
                    .ok_or(TailCallError::MathOverflow)?;
                market.pool_no = market
                    .pool_no
                    .checked_add(amount)
                    .ok_or(TailCallError::MathOverflow)?;
            }
        }

        emit!(BetPlaced {
            market: market.key(),
            bettor: ctx.accounts.bettor.key(),
            side,
            amount,
            pool_yes: market.pool_yes,
            pool_no: market.pool_no,
        });
        Ok(())
    }

    /// Settle a market after its deadline using a Pyth `PriceUpdateV2`
    /// account. The update must be fully verified, match the market feed
    /// id, and have `publish_time` in `[deadline, deadline + 3600]`.
    /// Outcome is YES iff the price return versus the start price is at
    /// least `threshold_bps`.
    pub fn settle(ctx: Context<Settle>) -> Result<()> {
        let market = &mut ctx.accounts.market;
        require!(market.status == MarketStatus::Open, TailCallError::AlreadySettled);
        let now = Clock::get()?.unix_timestamp;
        require!(now >= market.deadline, TailCallError::SettleTooEarly);

        let price_update = &ctx.accounts.price_update;
        require!(
            price_update.verification_level == VerificationLevel::Full,
            TailCallError::PriceNotFullyVerified
        );
        // get_price_unchecked verifies the feed id matches; freshness is
        // enforced by our explicit publish_time window below so that a
        // historical update at the deadline can settle a market late.
        let price = price_update
            .get_price_unchecked(&market.pyth_feed_id)
            .map_err(|_| TailCallError::FeedMismatch)?;
        require!(price.price > 0, TailCallError::InvalidPrice);
        require!(
            price.exponent.abs() <= MAX_EXPONENT_ABS,
            TailCallError::InvalidExponent
        );
        require!(
            price.publish_time >= market.deadline
                && price.publish_time <= market.deadline.saturating_add(SETTLE_WINDOW_SECS),
            TailCallError::PublishTimeOutOfWindow
        );

        let outcome = compute_outcome(
            market.start_price,
            market.start_exponent,
            price.price as i128,
            price.exponent,
            market.threshold_bps,
        )?;

        market.status = MarketStatus::Settled;
        market.outcome = Some(outcome);
        market.settle_price = price.price as i128;
        market.settle_exponent = price.exponent;
        market.settle_publish_time = price.publish_time;

        emit!(MarketSettled {
            market: market.key(),
            outcome,
            settle_price: market.settle_price,
            settle_exponent: market.settle_exponent,
            publish_time: price.publish_time,
            pool_yes: market.pool_yes,
            pool_no: market.pool_no,
        });
        Ok(())
    }

    /// Claim winnings (or a full refund when the winning pool is empty).
    /// Payout = winning_stake * total_pool / winning_pool, integer floor;
    /// the rounding dust (at most a few lamports) stays in the vault.
    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        let market = &mut ctx.accounts.market;
        require!(market.status == MarketStatus::Settled, TailCallError::MarketNotSettled);
        let outcome = market.outcome.ok_or(TailCallError::MarketNotSettled)?;

        let position = &mut ctx.accounts.position;
        require!(!position.claimed, TailCallError::AlreadyClaimed);

        let (winning_pool, winning_stake) = if outcome {
            (market.pool_yes, position.yes_amount)
        } else {
            (market.pool_no, position.no_amount)
        };
        let total_pool = market
            .pool_yes
            .checked_add(market.pool_no)
            .ok_or(TailCallError::MathOverflow)?;

        let (payout, refund) = if winning_pool == 0 {
            // Nobody backed the winning side: refund every stake in full
            // so no funds are ever locked in the vault.
            let stake = position
                .yes_amount
                .checked_add(position.no_amount)
                .ok_or(TailCallError::MathOverflow)?;
            require!(stake > 0, TailCallError::NothingToClaim);
            (stake, true)
        } else {
            require!(winning_stake > 0, TailCallError::NoWinningStake);
            (compute_payout(winning_stake, total_pool, winning_pool)?, false)
        };

        position.claimed = true;
        market.total_claimed = market
            .total_claimed
            .checked_add(payout)
            .ok_or(TailCallError::MathOverflow)?;

        // Pay out of the vault. The vault is program-owned and was funded
        // with its rent-exempt minimum at creation; payouts only ever
        // draw from bet pools, so the rent portion stays behind.
        let vault_info = ctx.accounts.vault.to_account_info();
        let claimer_info = ctx.accounts.claimer.to_account_info();
        require!(
            vault_info.lamports() >= payout,
            TailCallError::InsufficientVaultBalance
        );
        **vault_info.try_borrow_mut_lamports()? -= payout;
        **claimer_info.try_borrow_mut_lamports()? += payout;

        emit!(Claimed {
            market: market.key(),
            claimer: ctx.accounts.claimer.key(),
            payout,
            refund,
        });
        Ok(())
    }
}

/// Pure outcome computation: YES iff
/// `(settle - start) / start >= threshold_bps / 10_000`, evaluated by
/// cross-multiplication in i128 after normalizing both prices to a common
/// exponent. No division is performed, so there is no rounding bias at
/// the threshold boundary.
pub fn compute_outcome(
    start_price: i128,
    start_exponent: i32,
    settle_price: i128,
    settle_exponent: i32,
    threshold_bps: i32,
) -> Result<bool> {
    require!(start_price > 0, TailCallError::InvalidStartPrice);
    require!(settle_price > 0, TailCallError::InvalidPrice);
    let (start_scaled, settle_scaled) =
        normalize_exponents(start_price, start_exponent, settle_price, settle_exponent)?;
    // (settle - start) * 10_000 >= threshold_bps * start
    let diff = settle_scaled
        .checked_sub(start_scaled)
        .ok_or(TailCallError::PriceOverflow)?;
    let lhs = diff
        .checked_mul(BPS_DENOMINATOR)
        .ok_or(TailCallError::PriceOverflow)?;
    let rhs = (threshold_bps as i128)
        .checked_mul(start_scaled)
        .ok_or(TailCallError::PriceOverflow)?;
    Ok(lhs >= rhs)
}

/// Scale both prices to the smaller of the two exponents by multiplying
/// the price with the larger exponent by a power of ten (checked i128).
pub fn normalize_exponents(
    start_price: i128,
    start_exponent: i32,
    settle_price: i128,
    settle_exponent: i32,
) -> Result<(i128, i128)> {
    let diff = settle_exponent
        .checked_sub(start_exponent)
        .ok_or(TailCallError::PriceOverflow)?;
    if diff == 0 {
        Ok((start_price, settle_price))
    } else if diff > 0 {
        // settle exponent is larger: scale settle up.
        let factor = pow10_i128(diff as u32)?;
        let scaled = settle_price
            .checked_mul(factor)
            .ok_or(TailCallError::PriceOverflow)?;
        Ok((start_price, scaled))
    } else {
        let factor = pow10_i128(diff.unsigned_abs())?;
        let scaled = start_price
            .checked_mul(factor)
            .ok_or(TailCallError::PriceOverflow)?;
        Ok((scaled, settle_price))
    }
}

fn pow10_i128(exp: u32) -> Result<i128> {
    let mut result: i128 = 1;
    for _ in 0..exp {
        result = result.checked_mul(10).ok_or(TailCallError::PriceOverflow)?;
    }
    Ok(result)
}

/// Parimutuel payout: floor(winning_stake * total_pool / winning_pool),
/// computed in u128 so the multiplication cannot overflow for u64 inputs.
pub fn compute_payout(winning_stake: u64, total_pool: u64, winning_pool: u64) -> Result<u64> {
    require!(winning_pool > 0, TailCallError::NothingToClaim);
    let payout = (winning_stake as u128)
        .checked_mul(total_pool as u128)
        .ok_or(TailCallError::MathOverflow)?
        / (winning_pool as u128);
    u64::try_from(payout).map_err(|_| TailCallError::MathOverflow.into())
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum Side {
    Yes,
    No,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum MarketStatus {
    Open,
    Settled,
}

#[account]
pub struct Market {
    pub creator: Pubkey,
    pub token_mint: Pubkey,
    pub question: String,
    pub threshold_bps: i32,
    pub start_price: i128,
    pub start_exponent: i32,
    pub deadline: i64,
    pub pyth_feed_id: [u8; 32],
    pub pool_yes: u64,
    pub pool_no: u64,
    pub total_claimed: u64,
    pub status: MarketStatus,
    pub outcome: Option<bool>,
    pub market_id: u64,
    pub created_at: i64,
    pub settle_price: i128,
    pub settle_exponent: i32,
    pub settle_publish_time: i64,
    pub bump: u8,
    pub vault_bump: u8,
}

impl Market {
    // 8 discriminator + fields (question capped at MAX_QUESTION_LEN bytes)
    pub const SPACE: usize = 8
        + 32 // creator
        + 32 // token_mint
        + (4 + MAX_QUESTION_LEN) // question
        + 4 // threshold_bps
        + 16 // start_price
        + 4 // start_exponent
        + 8 // deadline
        + 32 // pyth_feed_id
        + 8 // pool_yes
        + 8 // pool_no
        + 8 // total_claimed
        + 1 // status
        + 2 // outcome
        + 8 // market_id
        + 8 // created_at
        + 16 // settle_price
        + 4 // settle_exponent
        + 8 // settle_publish_time
        + 1 // bump
        + 1; // vault_bump
}

#[account]
pub struct Vault {
    pub bump: u8,
}

impl Vault {
    pub const SPACE: usize = 8 + 1;
}

#[account]
pub struct Position {
    pub market: Pubkey,
    pub user: Pubkey,
    pub yes_amount: u64,
    pub no_amount: u64,
    pub claimed: bool,
    pub bump: u8,
}

impl Position {
    pub const SPACE: usize = 8 + 32 + 32 + 8 + 8 + 1 + 1;
}

// ---------------------------------------------------------------------------
// Instruction contexts
// ---------------------------------------------------------------------------

#[derive(Accounts)]
#[instruction(market_id: u64)]
pub struct CreateMarket<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(
        init,
        payer = creator,
        space = Market::SPACE,
        seeds = [b"market", creator.key().as_ref(), market_id.to_le_bytes().as_ref()],
        bump
    )]
    pub market: Account<'info, Market>,
    #[account(
        init,
        payer = creator,
        space = Vault::SPACE,
        seeds = [b"vault", market.key().as_ref()],
        bump
    )]
    pub vault: Account<'info, Vault>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct PlaceBet<'info> {
    #[account(mut)]
    pub bettor: Signer<'info>,
    #[account(
        mut,
        seeds = [b"market", market.creator.as_ref(), market.market_id.to_le_bytes().as_ref()],
        bump = market.bump
    )]
    pub market: Account<'info, Market>,
    #[account(
        mut,
        seeds = [b"vault", market.key().as_ref()],
        bump = market.vault_bump
    )]
    pub vault: Account<'info, Vault>,
    #[account(
        init_if_needed,
        payer = bettor,
        space = Position::SPACE,
        seeds = [b"position", market.key().as_ref(), bettor.key().as_ref()],
        bump
    )]
    pub position: Account<'info, Position>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Settle<'info> {
    pub settler: Signer<'info>,
    #[account(
        mut,
        seeds = [b"market", market.creator.as_ref(), market.market_id.to_le_bytes().as_ref()],
        bump = market.bump
    )]
    pub market: Account<'info, Market>,
    pub price_update: Account<'info, PriceUpdateV2>,
}

#[derive(Accounts)]
pub struct Claim<'info> {
    #[account(mut)]
    pub claimer: Signer<'info>,
    #[account(
        mut,
        seeds = [b"market", market.creator.as_ref(), market.market_id.to_le_bytes().as_ref()],
        bump = market.bump
    )]
    pub market: Account<'info, Market>,
    #[account(
        mut,
        seeds = [b"vault", market.key().as_ref()],
        bump = market.vault_bump
    )]
    pub vault: Account<'info, Vault>,
    #[account(
        mut,
        seeds = [b"position", market.key().as_ref(), claimer.key().as_ref()],
        bump = position.bump,
        has_one = market,
        constraint = position.user == claimer.key() @ TailCallError::Unauthorized
    )]
    pub position: Account<'info, Position>,
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

#[event]
pub struct MarketCreated {
    pub market: Pubkey,
    pub creator: Pubkey,
    pub token_mint: Pubkey,
    pub threshold_bps: i32,
    pub start_price: i128,
    pub start_exponent: i32,
    pub deadline: i64,
    pub pyth_feed_id: [u8; 32],
    pub question: String,
}

#[event]
pub struct BetPlaced {
    pub market: Pubkey,
    pub bettor: Pubkey,
    pub side: Side,
    pub amount: u64,
    pub pool_yes: u64,
    pub pool_no: u64,
}

#[event]
pub struct MarketSettled {
    pub market: Pubkey,
    pub outcome: bool,
    pub settle_price: i128,
    pub settle_exponent: i32,
    pub publish_time: i64,
    pub pool_yes: u64,
    pub pool_no: u64,
}

#[event]
pub struct Claimed {
    pub market: Pubkey,
    pub claimer: Pubkey,
    pub payout: u64,
    pub refund: bool,
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

#[error_code]
pub enum TailCallError {
    #[msg("Question must be 1..=200 bytes")]
    InvalidQuestion,
    #[msg("Start price must be positive")]
    InvalidStartPrice,
    #[msg("Price exponent out of supported range")]
    InvalidExponent,
    #[msg("Threshold bps out of supported range")]
    InvalidThreshold,
    #[msg("Deadline must be in the future")]
    InvalidDeadline,
    #[msg("Bet amount must be greater than zero")]
    InvalidAmount,
    #[msg("Market is not open")]
    MarketNotOpen,
    #[msg("Betting is closed: deadline has passed")]
    BettingClosed,
    #[msg("Market has already been settled")]
    AlreadySettled,
    #[msg("Market is not settled yet")]
    MarketNotSettled,
    #[msg("Cannot settle before the deadline")]
    SettleTooEarly,
    #[msg("Pyth feed id does not match the market feed id")]
    FeedMismatch,
    #[msg("Pyth price update is not fully verified")]
    PriceNotFullyVerified,
    #[msg("Pyth publish_time is outside the settlement window [deadline, deadline + 3600]")]
    PublishTimeOutOfWindow,
    #[msg("Pyth price must be positive")]
    InvalidPrice,
    #[msg("Price arithmetic overflowed i128")]
    PriceOverflow,
    #[msg("Arithmetic overflow")]
    MathOverflow,
    #[msg("Position has already been claimed")]
    AlreadyClaimed,
    #[msg("Position holds no stake on the winning side")]
    NoWinningStake,
    #[msg("Nothing to claim")]
    NothingToClaim,
    #[msg("Vault balance is insufficient for this payout")]
    InsufficientVaultBalance,
    #[msg("Position does not belong to the claimer")]
    Unauthorized,
}

// ---------------------------------------------------------------------------
// Unit tests for the pure math
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn outcome_yes_when_return_meets_threshold() {
        // start 100.00 (10000e-2), settle 120.00 -> +20% >= +20% threshold
        assert!(compute_outcome(10_000, -2, 12_000, -2, 2000).unwrap());
        // +19.99% < +20%
        assert!(!compute_outcome(10_000, -2, 11_999, -2, 2000).unwrap());
        // exactly at threshold counts as YES
        assert!(compute_outcome(10_000, -2, 12_000, -2, 2000).unwrap());
    }

    #[test]
    fn outcome_with_mixed_exponents() {
        // start $150.00000000 (Pyth style, exp -8), settle $165.00 (exp -2)
        // return = +10% >= +10%
        assert!(compute_outcome(15_000_000_000, -8, 16_500, -2, 1000).unwrap());
        // settle $164.99 -> +9.993% < +10%
        assert!(!compute_outcome(15_000_000_000, -8, 16_499, -2, 1000).unwrap());
        // reverse: start exp -2, settle exp -8
        assert!(compute_outcome(15_000, -2, 16_500_000_000, -8, 1000).unwrap());
    }

    #[test]
    fn outcome_negative_threshold() {
        // "down at least 10%" style market: threshold -1000 bps.
        // price -10% -> return -1000 >= -1000 -> YES
        assert!(compute_outcome(10_000, -2, 9_000, -2, -1000).unwrap());
        // price -5% -> -500 >= -1000 -> YES (did not fall 10%, question
        // phrasing decides meaning; math is return >= threshold)
        assert!(compute_outcome(10_000, -2, 9_500, -2, -1000).unwrap());
        // price -15% -> -1500 < -1000 -> NO
        assert!(!compute_outcome(10_000, -2, 8_500, -2, -1000).unwrap());
    }

    #[test]
    fn outcome_rejects_non_positive_prices() {
        assert!(compute_outcome(0, -2, 100, -2, 0).is_err());
        assert!(compute_outcome(100, -2, 0, -2, 0).is_err());
        assert!(compute_outcome(100, -2, -5, -2, 0).is_err());
    }

    #[test]
    fn payout_is_proportional_floor() {
        // stake 3 of winning pool 10, total pool 25 -> 7 (floor 7.5)
        assert_eq!(compute_payout(3, 25, 10).unwrap(), 7);
        // sole winner takes everything
        assert_eq!(compute_payout(10, 25, 10).unwrap(), 25);
        // zero winning pool is an error here (refund path handles it)
        assert!(compute_payout(3, 25, 0).is_err());
    }

    #[test]
    fn payout_sum_never_exceeds_pool() {
        // three winners 1,1,1 of pool_yes=3, total 10 -> 3+3+3=9 <= 10
        let total: u64 = [1u64, 1, 1]
            .iter()
            .map(|s| compute_payout(*s, 10, 3).unwrap())
            .sum();
        assert!(total <= 10);
    }
}
