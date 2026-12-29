# Live chat and audio

Version 3 of the published `TeamsWire` schema covers file refresh notices, signaling, live posts and receipts. The signaling and live frames use the same 16-byte session ID. Only the Home invitation handle is formatted as text. Both participants need matching app and schema versions. The page requires CommonApi's binary PSSZ mode for replies and events. The [page interface](ui/teams.ts) describes the typed methods and subscriptions.

Open Teams under Home, select a teammate’s direct conversation and choose **Go live**. The recipient can decline or **Join muted**. Each participant decides when to **Enable mic**, **Mute** and **Leave**. Home and the browser must permit microphone access for Teams. If the browser blocks playback, select **Play audio**.

Choose **Call alerts** in the sidebar to allow invitations while Teams is closed and Home stays open. You can change your decision in Home’s app settings. Opening an alert brings up Teams. It never joins or starts the microphone. Home applies your contact and notification preferences. The person inviting you must also be a member of the team open in Teams for the app to offer **Join muted**.

The live panel keeps its last 100 messages in memory and clears them on exit. A **Read** mark appears after the other participant sees your message in a focused, visible live panel, if they share read receipts. Presence in a direct conversation distinguishes online, away and undisclosed. Hidden presence shows no status.

Use the regular composer for messages that should persist in Files. These conversations retain their own unread counts and private reading positions. Leaving a call never forwards a pending live message to Files.

Checking presence can open a WebRTC connection. Teams asks only about the visible direct conversation, so opening a large team does not contact everyone. For saved messages, Teams sends content-free refresh hints to the current direct recipient and teammates whose online or away status it already knows. Others see new messages at the next Files refresh, normally within 20 seconds while Teams is open.

## Trust and scope

Supervisor owns the authenticated WebRTC data connection. It delivers invitation and hangup events, media signaling, messages, read receipts and content-free refresh hints for saved messages. The calling page pins the authenticated device instance before sending the invitation. Control events must match that account, instance and a random 128-bit call ID. An unanswered invitation times out after 40 seconds. Losing the Supervisor route ends the call and stops capture.

The client plugin validates binary PSSZ frames. A live message has a call ID, sequence number and up to 2,000 UTF-16 code units of text. A read receipt identifies the same call and sequence without text. The receipt goes through Supervisor’s receipt permission check. The app and its binary message schema both use `@teams`.

Only after consent does Teams create a separate audio-only WebRTC connection. Its offer and answer travel through Supervisor in up to eight PSSZ fragments of 3,000 bytes each. There is no app-owned data channel. The media uses SRTP and the ICE servers supplied by Home. The other participant can learn network addresses during negotiation. Across networks a connection may require a TURN relay.

## Reproduce the checks

In PsiDE open **Tests**, select **Discover**, and run `tests/peer.users.json`. Approve the test audio prompts for Alice and Bob in the lab.

The scenario loads three isolated accounts with their own client plugins and the production live adapter. Bob’s Home receives an invitation before Teams subscribes. Opening Teams delivers it once. Checks cover the muted join, two-way text, allowed and suppressed reads, online, away and hidden presence, blocking, decoded audio at a different synthetic frequency from each participant, microphone track shutdown and hangup. Carol receives no introductions, text, tracks or capture requests during Alice and Bob’s session. She subsequently receives and declines a separate invitation from Bob.

The roster is a test input. The run checks local ICE connectivity and the lab’s authenticated provider. It does not provision teams through Files, test physical microphones, exercise production Home controls or contact an external TURN server. The page checks in `tests/rows.test.mts` exercise the controls and distinguish live messages from saved drafts.
