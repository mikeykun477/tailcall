//! LiteSVM integration tests for TailCall.
//!
//! The Pyth `PriceUpdateV2` account is mocked by seeding a LiteSVM
//! account owned by the Pyth Solana Receiver program with bytes laid out
//! exactly as the receiver SDK serializes `PriceUpdateV2`
//! (8-byte Anchor discriminator + Borsh fields). This exercises the real
//! program deserialization path (`Account<'info, PriceUpdateV2>`),
//! including the owner check, without needing a live Pyth deployment.
//!
//! Run with: `anchor build && cargo test --manifest-path programs/tailcall/Cargo.toml`

use borsh1::{BorshDeserialize, BorshSerialize};
use litesvm::LiteSVM;
use sha2::{Digest, Sha256};
use solana_sdk::{
    account::Account,
    instruction::{AccountMeta, Instruction},
    pubkey::Pubkey,
    signature::{Keypair, Signer},
    system_program,
    transaction::Transaction,
};
use std::str::FromStr;

const PROGRAM_ID: &str = "2wx2Bi213GpfECSDFh1tY7kvsPTPHX9c7W2Wf52EnUFu";
/// Pyth Solana Receiver program id (pyth_solana_receiver_sdk::ID).
const PYTH_RECEIVER_ID: &str = "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ";
/// SOL/USD Pyth feed id (same on every chain).
const SOL_USD_FEED_HEX: &str = "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";

const LAMPORTS_PER_SOL: u64 = 1_000_000_000;
const TX_FEE: u64 = 5_000;

fn program_id() -> Pubkey {
    Pubkey::from_str(PROGRAM_ID).unwrap()
}

fn feed_id() -> [u8; 32] {
    let mut out = [0u8; 32];
    for i in 0..32 {
        out[i] = u8::from_str_radix(&SOL_USD_FEED_HEX[i * 2..i * 2 + 2], 16).unwrap();
    }
    out
}

fn discriminator(name: &str) -> [u8; 8] {
    let mut hasher = Sha256::new();
    hasher.update(format!("global:{name}").as_bytes());
    let hash = hasher.finalize();
    let mut disc = [0u8; 8];
    disc.copy_from_slice(&hash[..8]);
    disc
}

fn account_discriminator(name: &str) -> [u8; 8] {
    let mut hasher = Sha256::new();
    hasher.update(format!("account:{name}").as_bytes());
    let hash = hasher.finalize();
    let mut disc = [0u8; 8];
    disc.copy_from_slice(&hash[..8]);
    disc
}

#[derive(BorshSerialize, BorshDeserialize, Clone, Copy, PartialEq, Debug)]
enum Side {
    Yes,
    No,
}

#[derive(BorshSerialize)]
struct CreateMarketArgs {
    market_id: u64,
    question: String,
    token_mint: Pubkey,
    threshold_bps: i32,
    start_price: i128,
    start_exponent: i32,
    deadline: i64,
    pyth_feed_id: [u8; 32],
}

#[derive(BorshSerialize)]
struct PlaceBetArgs {
    side: Side,
    amount: u64,
}

#[derive(BorshDeserialize, Debug)]
#[allow(dead_code)]
struct MarketMirror {
    creator: Pubkey,
    token_mint: Pubkey,
    question: String,
    threshold_bps: i32,
    start_price: i128,
    start_exponent: i32,
    deadline: i64,
    pyth_feed_id: [u8; 32],
    pool_yes: u64,
    pool_no: u64,
    total_claimed: u64,
    status: u8,
    outcome: Option<bool>,
    market_id: u64,
    created_at: i64,
    settle_price: i128,
    settle_exponent: i32,
    settle_publish_time: i64,
    bump: u8,
    vault_bump: u8,
}

#[derive(BorshDeserialize, Debug)]
#[allow(dead_code)]
struct PositionMirror {
    market: Pubkey,
    user: Pubkey,
    yes_amount: u64,
    no_amount: u64,
    claimed: bool,
    bump: u8,
}

fn market_pda(creator: &Pubkey, market_id: u64) -> Pubkey {
    Pubkey::find_program_address(
        &[b"market", creator.as_ref(), &market_id.to_le_bytes()],
        &program_id(),
    )
    .0
}

fn vault_pda(market: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[b"vault", market.as_ref()], &program_id()).0
}

fn position_pda(market: &Pubkey, user: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(
        &[b"position", market.as_ref(), user.as_ref()],
        &program_id(),
    )
    .0
}

/// Build serialized PriceUpdateV2 account data mirroring
/// pyth-solana-receiver-sdk's layout.
fn price_update_data(feed: [u8; 32], price: i64, exponent: i32, publish_time: i64, full: bool) -> Vec<u8> {
    let mut data = Vec::new();
    data.extend_from_slice(&account_discriminator("PriceUpdateV2"));
    // write_authority
    data.extend_from_slice(Pubkey::new_unique().as_ref());
    // verification_level: Partial { num_signatures } = 0, Full = 1
    if full {
        data.push(1u8);
    } else {
        data.push(0u8);
        data.push(5u8);
    }
    // price_message
    data.extend_from_slice(&feed);
    data.extend_from_slice(&price.to_le_bytes());
    data.extend_from_slice(&1_000u64.to_le_bytes()); // conf
    data.extend_from_slice(&exponent.to_le_bytes());
    data.extend_from_slice(&publish_time.to_le_bytes());
    data.extend_from_slice(&(publish_time - 1).to_le_bytes()); // prev_publish_time
    data.extend_from_slice(&price.to_le_bytes()); // ema_price
    data.extend_from_slice(&1_000u64.to_le_bytes()); // ema_conf
    // posted_slot
    data.extend_from_slice(&1u64.to_le_bytes());
    data
}

fn seed_price_update(
    svm: &mut LiteSVM,
    feed: [u8; 32],
    price: i64,
    exponent: i32,
    publish_time: i64,
    full: bool,
) -> Pubkey {
    let key = Pubkey::new_unique();
    let data = price_update_data(feed, price, exponent, publish_time, full);
    let account = Account {
        lamports: 10_000_000,
        data,
        owner: Pubkey::from_str(PYTH_RECEIVER_ID).unwrap(),
        executable: false,
        rent_epoch: 0,
    };
    svm.set_account(key, account).unwrap();
    key
}

fn clock_timestamp(svm: &LiteSVM) -> i64 {
    svm.get_sysvar::<solana_sdk::clock::Clock>().unix_timestamp
}

fn warp_past(svm: &mut LiteSVM, target_ts: i64) {
    // LiteSVM's warp_to_slot only moves the slot, not unix_timestamp,
    // so set the Clock sysvar directly.
    let mut clock = svm.get_sysvar::<solana_sdk::clock::Clock>();
    clock.unix_timestamp = target_ts;
    clock.slot += 100;
    svm.set_sysvar(&clock);
    svm.expire_blockhash();
}

fn send(svm: &mut LiteSVM, ix: Instruction, payer: &Keypair, signers: &[&Keypair]) -> Result<(), String> {
    let blockhash = svm.latest_blockhash();
    let tx = Transaction::new_signed_with_payer(&[ix], Some(&payer.pubkey()), signers, blockhash);
    match svm.send_transaction(tx) {
        Ok(_) => Ok(()),
        Err(e) => Err(format!("{:?} logs={:?}", e.err, e.meta.logs)),
    }
}

fn create_market_ix(
    creator: &Pubkey,
    args: &CreateMarketArgs,
) -> (Instruction, Pubkey) {
    let market = market_pda(creator, args.market_id);
    let vault = vault_pda(&market);
    let mut data = discriminator("create_market").to_vec();
    data.extend_from_slice(&borsh1::to_vec(args).unwrap());
    let ix = Instruction {
        program_id: program_id(),
        accounts: vec![
            AccountMeta::new(*creator, true),
            AccountMeta::new(market, false),
            AccountMeta::new(vault, false),
            AccountMeta::new_readonly(system_program::id(), false),
        ],
        data,
    };
    (ix, market)
}

fn place_bet_ix(bettor: &Pubkey, market: &Pubkey, side: Side, amount: u64) -> Instruction {
    let mut data = discriminator("place_bet").to_vec();
    data.extend_from_slice(&borsh1::to_vec(&PlaceBetArgs { side, amount }).unwrap());
    Instruction {
        program_id: program_id(),
        accounts: vec![
            AccountMeta::new(*bettor, true),
            AccountMeta::new(*market, false),
            AccountMeta::new(vault_pda(market), false),
            AccountMeta::new(position_pda(market, bettor), false),
            AccountMeta::new_readonly(system_program::id(), false),
        ],
        data,
    }
}

fn settle_ix(settler: &Pubkey, market: &Pubkey, price_update: &Pubkey) -> Instruction {
    Instruction {
        program_id: program_id(),
        accounts: vec![
            AccountMeta::new_readonly(*settler, true),
            AccountMeta::new(*market, false),
            AccountMeta::new_readonly(*price_update, false),
        ],
        data: discriminator("settle").to_vec(),
    }
}

fn claim_ix(claimer: &Pubkey, market: &Pubkey) -> Instruction {
    Instruction {
        program_id: program_id(),
        accounts: vec![
            AccountMeta::new(*claimer, true),
            AccountMeta::new(*market, false),
            AccountMeta::new(vault_pda(market), false),
            AccountMeta::new(position_pda(market, claimer), false),
        ],
        data: discriminator("claim").to_vec(),
    }
}

fn fetch_market(svm: &LiteSVM, market: &Pubkey) -> MarketMirror {
    let account = svm.get_account(market).expect("market account");
    MarketMirror::deserialize(&mut &account.data[8..]).unwrap()
}

fn fetch_position(svm: &LiteSVM, market: &Pubkey, user: &Pubkey) -> PositionMirror {
    let account = svm
        .get_account(&position_pda(market, user))
        .expect("position account");
    PositionMirror::deserialize(&mut &account.data[8..]).unwrap()
}

fn balance(svm: &LiteSVM, key: &Pubkey) -> u64 {
    svm.get_account(key).map(|a| a.lamports).unwrap_or(0)
}

struct Setup {
    svm: LiteSVM,
    creator: Keypair,
    alice: Keypair,
    bob: Keypair,
    carol: Keypair,
}

fn setup() -> Setup {
    let mut svm = LiteSVM::new();
    let program_bytes = include_bytes!("../../../target/deploy/tailcall.so");
    svm.add_program(program_id(), program_bytes);
    let creator = Keypair::new();
    let alice = Keypair::new();
    let bob = Keypair::new();
    let carol = Keypair::new();
    for kp in [&creator, &alice, &bob, &carol] {
        svm.airdrop(&kp.pubkey(), 100 * LAMPORTS_PER_SOL).unwrap();
    }
    Setup { svm, creator, alice, bob, carol }
}

/// Create a market: SOL +10% by deadline, start $150.00 (exp -8).
fn create_default_market(s: &mut Setup, market_id: u64, threshold_bps: i32) -> (Pubkey, i64) {
    let now = clock_timestamp(&s.svm);
    let deadline = now + 100;
    let args = CreateMarketArgs {
        market_id,
        question: "Will SOL be up at least 10% by the deadline?".to_string(),
        token_mint: Pubkey::new_unique(),
        threshold_bps,
        start_price: 15_000_000_000,
        start_exponent: -8,
        deadline,
        pyth_feed_id: feed_id(),
    };
    let (ix, market) = create_market_ix(&s.creator.pubkey(), &args);
    send(&mut s.svm, ix, &s.creator, &[&s.creator]).expect("create_market");
    (market, deadline)
}

#[test]
fn yes_wins_proportional_claims() {
    let mut s = setup();
    let (market, deadline) = create_default_market(&mut s, 1, 1000);

    // Alice 2 SOL YES, Bob 1 SOL YES, Carol 3 SOL NO.
    send(&mut s.svm, place_bet_ix(&s.alice.pubkey(), &market, Side::Yes, 2 * LAMPORTS_PER_SOL), &s.alice, &[&s.alice]).unwrap();
    send(&mut s.svm, place_bet_ix(&s.bob.pubkey(), &market, Side::Yes, 1 * LAMPORTS_PER_SOL), &s.bob, &[&s.bob]).unwrap();
    send(&mut s.svm, place_bet_ix(&s.carol.pubkey(), &market, Side::No, 3 * LAMPORTS_PER_SOL), &s.carol, &[&s.carol]).unwrap();

    let m = fetch_market(&s.svm, &market);
    assert_eq!(m.pool_yes, 3 * LAMPORTS_PER_SOL);
    assert_eq!(m.pool_no, 3 * LAMPORTS_PER_SOL);
    assert_eq!(m.status, 0);
    assert_eq!(fetch_position(&s.svm, &market, &s.alice.pubkey()).yes_amount, 2 * LAMPORTS_PER_SOL);

    // Settle: $170.00 = +13.3% >= +10% -> YES.
    warp_past(&mut s.svm, deadline + 1);
    let pu = seed_price_update(&mut s.svm, feed_id(), 17_000_000_000, -8, deadline + 10, true);
    send(&mut s.svm, settle_ix(&s.creator.pubkey(), &market, &pu), &s.creator, &[&s.creator]).expect("settle");

    let m = fetch_market(&s.svm, &market);
    assert_eq!(m.status, 1);
    assert_eq!(m.outcome, Some(true));

    // Alice: 2 * 6 / 3 = 4 SOL. Bob: 1 * 6 / 3 = 2 SOL.
    let alice_before = balance(&s.svm, &s.alice.pubkey());
    send(&mut s.svm, claim_ix(&s.alice.pubkey(), &market), &s.alice, &[&s.alice]).expect("alice claim");
    assert_eq!(balance(&s.svm, &s.alice.pubkey()), alice_before + 4 * LAMPORTS_PER_SOL - TX_FEE);
    assert!(fetch_position(&s.svm, &market, &s.alice.pubkey()).claimed);

    let bob_before = balance(&s.svm, &s.bob.pubkey());
    send(&mut s.svm, claim_ix(&s.bob.pubkey(), &market), &s.bob, &[&s.bob]).expect("bob claim");
    assert_eq!(balance(&s.svm, &s.bob.pubkey()), bob_before + 2 * LAMPORTS_PER_SOL - TX_FEE);

    // Carol backed NO: no winning stake.
    let err = send(&mut s.svm, claim_ix(&s.carol.pubkey(), &market), &s.carol, &[&s.carol]).unwrap_err();
    assert!(err.contains("NoWinningStake"), "unexpected error: {err}");

    // Double claim is rejected.
    s.svm.expire_blockhash();
    let err = send(&mut s.svm, claim_ix(&s.alice.pubkey(), &market), &s.alice, &[&s.alice]).unwrap_err();
    assert!(err.contains("AlreadyClaimed"), "unexpected error: {err}");

    assert_eq!(fetch_market(&s.svm, &market).total_claimed, 6 * LAMPORTS_PER_SOL);
}

#[test]
fn no_wins_when_threshold_missed() {
    let mut s = setup();
    // Threshold +20%; settle price +5% -> NO wins.
    let (market, deadline) = create_default_market(&mut s, 2, 2000);
    send(&mut s.svm, place_bet_ix(&s.alice.pubkey(), &market, Side::Yes, 1 * LAMPORTS_PER_SOL), &s.alice, &[&s.alice]).unwrap();
    send(&mut s.svm, place_bet_ix(&s.carol.pubkey(), &market, Side::No, 1 * LAMPORTS_PER_SOL), &s.carol, &[&s.carol]).unwrap();

    warp_past(&mut s.svm, deadline + 1);
    let pu = seed_price_update(&mut s.svm, feed_id(), 15_750_000_000, -8, deadline + 5, true);
    send(&mut s.svm, settle_ix(&s.creator.pubkey(), &market, &pu), &s.creator, &[&s.creator]).expect("settle");

    let m = fetch_market(&s.svm, &market);
    assert_eq!(m.outcome, Some(false));

    // Carol is the sole NO bettor: takes the whole 2 SOL pool.
    let before = balance(&s.svm, &s.carol.pubkey());
    send(&mut s.svm, claim_ix(&s.carol.pubkey(), &market), &s.carol, &[&s.carol]).expect("carol claim");
    assert_eq!(balance(&s.svm, &s.carol.pubkey()), before + 2 * LAMPORTS_PER_SOL - TX_FEE);

    let err = send(&mut s.svm, claim_ix(&s.alice.pubkey(), &market), &s.alice, &[&s.alice]).unwrap_err();
    assert!(err.contains("NoWinningStake"), "unexpected error: {err}");
}

#[test]
fn bet_after_deadline_rejected() {
    let mut s = setup();
    let (market, deadline) = create_default_market(&mut s, 3, 1000);
    warp_past(&mut s.svm, deadline + 1);
    let err = send(&mut s.svm, place_bet_ix(&s.alice.pubkey(), &market, Side::Yes, LAMPORTS_PER_SOL), &s.alice, &[&s.alice]).unwrap_err();
    assert!(err.contains("BettingClosed"), "unexpected error: {err}");
}

#[test]
fn settle_window_and_timing_rules() {
    let mut s = setup();
    let (market, deadline) = create_default_market(&mut s, 4, 1000);
    send(&mut s.svm, place_bet_ix(&s.alice.pubkey(), &market, Side::Yes, LAMPORTS_PER_SOL), &s.alice, &[&s.alice]).unwrap();

    // Too early: clock still before deadline.
    let pu = seed_price_update(&mut s.svm, feed_id(), 17_000_000_000, -8, deadline + 10, true);
    let err = send(&mut s.svm, settle_ix(&s.creator.pubkey(), &market, &pu), &s.creator, &[&s.creator]).unwrap_err();
    assert!(err.contains("SettleTooEarly"), "unexpected error: {err}");

    warp_past(&mut s.svm, deadline + 1);

    // publish_time before the deadline: rejected.
    let pu_early = seed_price_update(&mut s.svm, feed_id(), 17_000_000_000, -8, deadline - 1, true);
    let err = send(&mut s.svm, settle_ix(&s.creator.pubkey(), &market, &pu_early), &s.creator, &[&s.creator]).unwrap_err();
    assert!(err.contains("PublishTimeOutOfWindow"), "unexpected error: {err}");

    // publish_time after the window: rejected.
    let pu_late = seed_price_update(&mut s.svm, feed_id(), 17_000_000_000, -8, deadline + 3601, true);
    let err = send(&mut s.svm, settle_ix(&s.creator.pubkey(), &market, &pu_late), &s.creator, &[&s.creator]).unwrap_err();
    assert!(err.contains("PublishTimeOutOfWindow"), "unexpected error: {err}");

    // Wrong feed id: rejected.
    let pu_wrong_feed = seed_price_update(&mut s.svm, [7u8; 32], 17_000_000_000, -8, deadline + 10, true);
    let err = send(&mut s.svm, settle_ix(&s.creator.pubkey(), &market, &pu_wrong_feed), &s.creator, &[&s.creator]).unwrap_err();
    assert!(err.contains("FeedMismatch"), "unexpected error: {err}");

    // Partially verified update: rejected.
    let pu_partial = seed_price_update(&mut s.svm, feed_id(), 17_000_000_000, -8, deadline + 10, false);
    let err = send(&mut s.svm, settle_ix(&s.creator.pubkey(), &market, &pu_partial), &s.creator, &[&s.creator]).unwrap_err();
    assert!(err.contains("PriceNotFullyVerified"), "unexpected error: {err}");

    // Historical update inside the window settles even when the clock is
    // far past the deadline (late settle with a Hermes update at the
    // deadline timestamp).
    warp_past(&mut s.svm, deadline + 100_000);
    let pu_hist = seed_price_update(&mut s.svm, feed_id(), 17_000_000_000, -8, deadline + 60, true);
    send(&mut s.svm, settle_ix(&s.creator.pubkey(), &market, &pu_hist), &s.creator, &[&s.creator]).expect("historical settle");
    assert_eq!(fetch_market(&s.svm, &market).outcome, Some(true));

    // Settling twice is rejected.
    s.svm.expire_blockhash();
    let err = send(&mut s.svm, settle_ix(&s.creator.pubkey(), &market, &pu_hist), &s.creator, &[&s.creator]).unwrap_err();
    assert!(err.contains("AlreadySettled"), "unexpected error: {err}");
}

#[test]
fn refund_when_winning_pool_empty() {
    let mut s = setup();
    let (market, deadline) = create_default_market(&mut s, 5, 1000);
    // Only NO bets; price jumps +13.3% so YES wins with an empty pool.
    send(&mut s.svm, place_bet_ix(&s.carol.pubkey(), &market, Side::No, 2 * LAMPORTS_PER_SOL), &s.carol, &[&s.carol]).unwrap();
    send(&mut s.svm, place_bet_ix(&s.bob.pubkey(), &market, Side::No, 1 * LAMPORTS_PER_SOL), &s.bob, &[&s.bob]).unwrap();

    warp_past(&mut s.svm, deadline + 1);
    let pu = seed_price_update(&mut s.svm, feed_id(), 17_000_000_000, -8, deadline + 10, true);
    send(&mut s.svm, settle_ix(&s.creator.pubkey(), &market, &pu), &s.creator, &[&s.creator]).expect("settle");
    assert_eq!(fetch_market(&s.svm, &market).outcome, Some(true));

    // Full refunds.
    let carol_before = balance(&s.svm, &s.carol.pubkey());
    send(&mut s.svm, claim_ix(&s.carol.pubkey(), &market), &s.carol, &[&s.carol]).expect("carol refund");
    assert_eq!(balance(&s.svm, &s.carol.pubkey()), carol_before + 2 * LAMPORTS_PER_SOL - TX_FEE);

    let bob_before = balance(&s.svm, &s.bob.pubkey());
    send(&mut s.svm, claim_ix(&s.bob.pubkey(), &market), &s.bob, &[&s.bob]).expect("bob refund");
    assert_eq!(balance(&s.svm, &s.bob.pubkey()), bob_before + 1 * LAMPORTS_PER_SOL - TX_FEE);
}

#[test]
fn claim_before_settle_rejected_and_invalid_create_args() {
    let mut s = setup();
    let (market, _deadline) = create_default_market(&mut s, 6, 1000);
    send(&mut s.svm, place_bet_ix(&s.alice.pubkey(), &market, Side::Yes, LAMPORTS_PER_SOL), &s.alice, &[&s.alice]).unwrap();
    let err = send(&mut s.svm, claim_ix(&s.alice.pubkey(), &market), &s.alice, &[&s.alice]).unwrap_err();
    assert!(err.contains("MarketNotSettled"), "unexpected error: {err}");

    // Zero-amount bet rejected.
    let err = send(&mut s.svm, place_bet_ix(&s.alice.pubkey(), &market, Side::Yes, 0), &s.alice, &[&s.alice]).unwrap_err();
    assert!(err.contains("InvalidAmount"), "unexpected error: {err}");

    // Past deadline rejected at creation.
    let now = clock_timestamp(&s.svm);
    let args = CreateMarketArgs {
        market_id: 7,
        question: "bad deadline".to_string(),
        token_mint: Pubkey::new_unique(),
        threshold_bps: 1000,
        start_price: 15_000_000_000,
        start_exponent: -8,
        deadline: now - 1,
        pyth_feed_id: feed_id(),
    };
    let (ix, _) = create_market_ix(&s.creator.pubkey(), &args);
    let err = send(&mut s.svm, ix, &s.creator, &[&s.creator]).unwrap_err();
    assert!(err.contains("InvalidDeadline"), "unexpected error: {err}");
}
