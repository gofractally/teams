//! Real Teams client, independent plugin instances and Vault keys. PsiDE's
//! devices.users.json tests transport. Here we control Files and can also
//! exercise damaged rows, races, retention and loss of access to the source.
mod common;
use common::*;
use psibase_client_plugin::host::{AppKey, DecapItem};
use teams_client_plugin::api::{Draft, Line, NewMessage, Unread};

fn args(team: &[u8; 16], channel: &str) -> ([u8; 16], String) {
    (team.to_owned(), channel.to_owned())
}

fn text(s: &str) -> NewMessage {
    NewMessage {
        text: s.to_owned(),
        ..NewMessage::default()
    }
}

fn notify(peer: &Peer, method: &'static str, args: impl psio::pssz::PsszPack<psio::Pssz>) {
    let body = psio::to_pssz(&args);
    assert!(peer.on(move |h| h.raw(method, body)).unwrap().is_empty());
}

fn pair() -> (World, Peer, Peer, [u8; 16]) {
    let world = World::new();
    let mac = world.device_named("alice", "mac");
    let bob = world.device("bob");
    let team = mac.create_team("Field notes");
    mac.invite(&team, "bob");
    assert_eq!(bob.join("alice"), team);
    (world, mac, bob, team)
}

// Deliver only the opt-in tables. Preserve the destination's own writer.
fn deliver(world: &World, from: &str, to: &str, receiver: &Peer) {
    let rows = world.shared(|w| {
        let rows = w.devices[from].tables.clone();
        let target = &mut w.devices.entry(to.to_string()).or_default().tables;
        for (name, data) in rows.iter().filter(|(k, _)| k.starts_with("shared/v1/")) {
            target.entry(name.clone()).or_default().extend(data.clone());
        }
        rows
    });
    for (name, data) in rows
        .into_iter()
        .filter(|(k, _)| k.starts_with("shared/v1/"))
    {
        notify(
            receiver,
            "shared_changed",
            (name, data.into_keys().collect::<Vec<_>>()),
        );
    }
}

#[test]
fn only_sealed_verified_display_lines_cross_the_device_boundary() {
    let (world, mac, bob, team) = pair();
    let post = bob.write(START_MS + 1, &team, "general", text("Meeting by the river"));
    let dm = bob.write(START_MS + 2, &team, "@alice", text("Bring my compass"));
    mac.refresh(&team);
    assert_eq!(mac.lines(&team, "general"), [post.clone()]);
    assert_eq!(mac.lines(&team, "@bob"), [dm.clone()]);
    let writes = world.count("apply shared/v1/Recent");
    assert_eq!(writes, 2);
    mac.lines(&team, "general");
    assert_eq!(world.count("apply shared/v1/Recent"), writes);
    let captured = world.shared(|w| w.devices["mac"].tables.clone());
    assert_eq!(captured.len(), 2);
    assert!(captured.contains_key("shared/v1/Profile"));
    for bytes in captured["shared/v1/Recent"].values() {
        for plain in [post.text.as_bytes(), dm.text.as_bytes(), &team[..]] {
            assert!(!bytes.windows(plain.len()).any(|b| b == plain));
        }
    }
    // Optional, disposable inputs for the browser scenario. No production keys.
    if std::env::var_os("TEAMS_TEST_CAPTURE").is_some() {
        let hex = |v: &[u8]| v.iter().map(|b| format!("{b:02x}")).collect::<String>();
        let vault = Vault::of("alice");
        let eph = vault.own_key("personal").to_vec();
        let context = b"teams/1/personal".to_vec();
        let secret = vault.decap(
            &AppKey::plain("personal"),
            &[DecapItem {
                eph: eph.clone(),
                context: context.clone(),
            }],
        );
        eprintln!(
            "CAPTURE {} {} {} {} {} {}",
            hex(&team),
            hex(&post.id),
            hex(&dm.id),
            hex(&eph),
            hex(&context),
            hex(&secret[0])
        );
        for (key, value) in &captured["shared/v1/Recent"] {
            eprintln!("ROW {} {}", hex(key), hex(value));
        }
    }
    // No Files, no cached authorization on the new device. Read-only
    // personal history remains available and cannot create a membership.
    world.shared(|w| w.files.clear());
    let phone = world.device_named("alice", "phone");
    let carol = world.device("carol");
    deliver(&world, "mac", "phone", &phone);
    assert_eq!(phone.teams().len(), 0);
    assert!(phone
        .try_call::<_, String>(
            "send",
            (team.clone(), "general".to_string(), text("No access"))
        )
        .is_err());
    assert_eq!(phone.lines(&team, "general"), [post.clone()]);
    assert_eq!(phone.lines(&team, "@bob"), [dm.clone()]);
    deliver(&world, "mac", "carol", &carol);
    assert!(carol
        .call::<_, Vec<Line>>("cached_lines", args(&team, "@bob"))
        .is_empty());
    assert!(phone.mark_read(&team, "@bob", &dm.id));
    deliver(&world, "phone", "mac", &mac);
    assert_eq!(
        mac.call::<_, Unread>("cached_unread", args(&team, "@bob"))
            .count,
        0
    );
    assert_eq!(
        mac.call::<_, Unread>("cached_unread", args(&team, "general"))
            .count,
        1
    );
    world.shared(|w| {
        let r = w
            .devices
            .get_mut("phone")
            .unwrap()
            .tables
            .get_mut("shared/v1/Recent")
            .unwrap();
        for bytes in r.values_mut() {
            *bytes.last_mut().unwrap() ^= 1;
        }
    });
    assert!(phone
        .call::<_, Vec<Line>>("cached_lines", args(&team, "@bob"))
        .is_empty());
}

#[test]
fn drafts_are_private_paginated_and_can_be_deleted() {
    let (world, mac, _, team) = pair();
    let phone = world.device_named("alice", "phone");
    for i in 0..18 {
        notify(
            &mac,
            "set_draft",
            (
                team.clone(),
                format!("channel-{i}"),
                format!("Private draft {i}"),
            ),
        );
    }
    deliver(&world, "mac", "phone", &phone);
    assert_eq!(
        phone.call::<_, Vec<Draft>>("drafts", (team.clone(),)).len(),
        18
    );
    assert_eq!(
        phone.call::<_, String>("draft", args(&team, "channel-9")),
        "Private draft 9"
    );
    phone.on(|h| h.locked = true);
    assert!(phone
        .try_call::<_, String>("draft", args(&team, "channel-9"))
        .is_err());
    phone.on(|h| h.locked = false);
    notify(
        &phone,
        "set_draft",
        (team.clone(), "channel-9".to_owned(), String::new()),
    );
    assert_eq!(
        phone.call::<_, String>("draft", args(&team, "channel-9")),
        ""
    );
    assert_eq!(
        phone.call::<_, Vec<Draft>>("drafts", (team.clone(),)).len(),
        17
    );
    assert!(phone
        .try_call::<_, ()>(
            "set_draft",
            (team.clone(), "bad/name".to_string(), "text".to_string())
        )
        .is_err());
}

#[test]
fn a_later_sync_of_an_older_position_cannot_revive_a_read_message() {
    let (world, mac, bob, team) = pair();
    let one = bob.write(START_MS + 1, &team, "general", text("First"));
    let two = bob.write(START_MS + 2, &team, "general", text("Second"));
    mac.refresh(&team);
    let phone = world.device_named("alice", "phone");
    assert!(mac.mark_read(&team, "general", &two.id));
    assert!(phone.mark_read(&team, "general", &one.id));
    assert_eq!(phone.unread(&team)[0].count, 1);
    deliver(&world, "phone", "mac", &mac);
    deliver(&world, "mac", "phone", &phone);
    assert!(mac.unread(&team).is_empty());
    assert!(phone.unread(&team).is_empty());
    world.shared(|w| {
        assert_eq!(w.devices["mac"].tables["shared/v1/Read"].len(), 2);
        assert_ne!(
            w.devices["mac"].tables["Writer"],
            w.devices["phone"].tables["Writer"]
        );
    });
}

#[test]
fn cached_lines_honor_the_known_retention_period_offline() {
    let (world, mac, bob, team) = pair();
    mac.set_history(START_MS, &team, "general", 1);
    bob.write(START_MS + 1, &team, "general", text("One day"));
    mac.refresh(&team);
    // A retention notice and the message itself.
    assert_eq!(mac.lines(&team, "general").len(), 2);
    let phone = world.device_named("alice", "phone");
    deliver(&world, "mac", "phone", &phone);
    assert_eq!(
        phone
            .call::<_, Vec<Line>>("cached_lines", args(&team, "general"))
            .len(),
        2
    );
    phone.clock(START_MS + 2 * teams_client_plugin::fold::DAY_MS);
    assert!(phone
        .call::<_, Vec<Line>>("cached_lines", args(&team, "general"))
        .is_empty());
}

#[test]
fn a_warm_conversation_cannot_overwrite_newly_synced_lines_with_old_files() {
    let (world, mac, bob, team) = pair();
    bob.write(START_MS + 1, &team, "general", text("First"));
    let phone = world.device_named("alice", "phone");
    assert_eq!(phone.lines(&team, "general").len(), 1);
    bob.write(START_MS + 2, &team, "general", text("Second"));
    mac.refresh(&team);
    let current = mac.lines(&team, "general");
    assert_eq!(current.len(), 2);
    deliver(&world, "mac", "phone", &phone);
    let before = world.count("apply shared/v1/Recent");
    assert_eq!(phone.lines(&team, "general"), current);
    assert_eq!(world.count("apply shared/v1/Recent"), before);
}

#[test]
fn an_open_device_reopens_its_own_files_after_a_membership_or_bookmark_change() {
    let world = World::new();
    let phone = world.device_named("alice", "phone");
    let mac = world.device_named("alice", "mac");
    assert!(phone.teams().is_empty());
    let team = mac.create_team("Team on another device");
    assert!(phone.teams().is_empty());
    let before = world.asked();
    deliver(&world, "mac", "phone", &phone);
    assert_eq!(
        world.asked(),
        before,
        "an invalidation must not open Files or Vault"
    );
    assert_eq!(phone.teams()[0].id, team);
    let message = mac.write(START_MS + 2, &team, "general", text("Keep this"));
    phone.refresh(&team);
    assert!(!phone.lines(&team, "general")[0].saved);
    let _: String = mac.call("save", (team.clone(), message.id, true));
    deliver(&world, "mac", "phone", &phone);
    assert!(phone.lines(&team, "general")[0].saved);
}

#[test]
fn old_files_are_only_upgraded_on_write_and_bad_ids_never_overwrite_a_part() {
    use teams_client_plugin::{
        fold::{Stored, StoredChannel},
        open_with, seal_with,
    };
    // The original release encoded IDs as 32 lowercase digits and events as
    // a tag and separate payload. Build the fixture independently of the reader.
    #[derive(psio::PsszPack)]
    struct OldEntry {
        id: String,
        conv: String,
        at_ms: u64,
        kind: u8,
        text: String,
        mentions: Vec<String>,
        pictures: Vec<(String, String, String, u32, u32)>,
        parent: String,
        also: bool,
        target: String,
        emoji: String,
        on: bool,
    }
    #[derive(psio::PsszPack)]
    struct OldPart {
        v: u32,
        channels: Vec<StoredChannel>,
        members: Vec<String>,
        entries: Vec<OldEntry>,
    }

    let world = World::new();
    let team = world.device("alice").create_team("Orchard");
    let secret = world.secret_of("alice", &team);
    let name = psio::hex::to_hex_lower(team);
    let location = ("alice".to_owned(), format!("t/{name}/0"));
    let install_old = |id: String, salt: u8| {
        let old = OldPart {
            v: 1,
            channels: vec![StoredChannel {
                id: "general".into(),
                name: "general".into(),
                ..Default::default()
            }],
            members: vec![],
            entries: vec![OldEntry {
                id,
                conv: "general".into(),
                at_ms: START_MS,
                kind: 0,
                text: "The old post".into(),
                mentions: vec![],
                pictures: vec![],
                parent: String::new(),
                also: false,
                target: String::new(),
                emoji: String::new(),
                on: false,
            }],
        };
        let sealed = seal_with(
            &secret,
            &[salt; 32],
            format!("teams/1/file/{name}/alice/0"),
            &psio::to_pssz(&old),
        )
        .unwrap();
        world.shared(|w| w.files.insert(location.clone(), sealed.clone()));
        sealed
    };
    let current = || world.shared(|w| w.files[&location].clone());
    let initial = install_old("4d".repeat(16), 1);
    let alice = world.device_named("alice", "first");
    let old = alice.lines(&team, "general");
    assert_eq!(old.len(), 1);
    assert_eq!(old[0].id, [0x4d; 16]);
    assert_eq!(old[0].text, "The old post");
    assert_eq!(current(), initial);
    alice.write(START_MS + 1, &team, "general", text("The new post"));
    let body = open_with(
        &secret,
        psio::to_pssz(&("teams/2/file", team, "alice", 0u64)),
        &current(),
    )
    .unwrap();
    let stored: Stored = psio::from_pssz(&body).unwrap();
    assert_eq!(stored.entries.len(), 2);
    assert_eq!(stored.entries[0].id, old[0].id);
    assert_eq!(stored.entries[1].text, "The new post");
    let other = world.device_named("alice", "second");
    assert_eq!(other.lines(&team, "general").len(), 2);

    let invalid = install_old("invalid".into(), 2);
    let third = world.device_named("alice", "third");
    assert_eq!(third.team(&team).unread_from, ["alice"]);
    // A warm view still knows the channel, so it reaches the final read
    // before appending. The unreadable part must never become an empty one.
    let failure = other
        .try_call::<_, [u8; 16]>("send", (team, "general".to_owned(), text("Should fail")))
        .unwrap_err();
    assert!(failure.contains("could not be opened"), "{failure}");
    assert_eq!(current(), invalid);
}

#[test]
fn outgoing_messages_are_checked_and_all_images_pass_before_files_is_touched() {
    use teams_client_plugin::api::{LivePost, NewPicture};
    let world = World::new();
    let alice = world.device("alice");
    let team = alice.create_team("Orchard");
    assert_eq!(world.count("moderate team"), 1);
    let live = |text| {
        alice.call::<_, Vec<u8>>(
            "pack_live",
            (LivePost {
                id: [8; 16],
                number: 1,
                text,
            },),
        )
    };
    live(None);
    assert_eq!(world.count("moderate live"), 0);
    live(Some("Hello".into()));
    assert_eq!(world.count("moderate live"), 1);
    let initial = world.count("write ");
    let image = |byte| NewPicture {
        name: "sample.png".into(),
        mime: "image/png".into(),
        bytes: vec![byte],
        width: 1,
        height: 1,
    };
    world.shared(|w| w.rejected_image = Some(vec![2]));
    let message = NewMessage {
        pictures: vec![image(1), image(2)],
        ..text("Both images")
    };
    let err = alice
        .try_call::<_, [u8; 16]>("send", (team, "general".to_owned(), message))
        .unwrap_err();
    assert!(err.contains("Veil blocked"), "{err}");
    assert_eq!(world.count("moderate message"), 1);
    assert_eq!(world.count("check image"), 2);
    assert_eq!(world.count("write "), initial);
}
