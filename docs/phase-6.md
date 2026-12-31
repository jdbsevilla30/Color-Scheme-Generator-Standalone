# Phase 6 · Live Preview chat

Use **Share preview** for a temporary conversation about a design. Use [project comments](phase-5.md) for feedback that should stay with a saved project.

## Start a conversation

1. Open **Share preview** in the website editor and enable **Live Preview**.
2. Choose **Session chat**. **Open to all guests** is the default for new sessions. Anyone who can open the live preview can see recent messages. For a limited group, select **Only approved guests** before sharing the link. **Chat off** keeps the session focused on the preview.
3. Choose **Start session**, then **Copy live preview link**. Send it to your guests. An optional session password in **Advanced settings** controls entry to the preview.
4. Close the share dialog and open **Live chat**. Guests can choose a display name under **People** when they have permission to send messages. The host appears as **Owner**.

Press Enter to send a message or Shift+Enter for a new line. The smile button adds, changes or removes your reaction. Open **Pin to preview** to click a heading, button, card or another element. You can also choose an element from the list using the keyboard. Select a pin in chat to highlight that element. If the owner switches templates, the pin points back to the original template and stays unavailable until it returns.

## View the shared website

The website fills the space below the toolbar and adapts to your window as you resize or rotate the device. Select **Hide preview toolbar** to use the whole screen. The arrow at the top center brings the toolbar back.

<img src="phase-6-viewport.png" alt="Shared Field Day Forum preview filling the window below a toolbar with chat, device size, theme and expand controls." />

Choose **Match editor** to follow the owner’s current desktop, tablet, mobile or 1080p preset. Choose **Fit window** to return to your own screen size. When the owner allows downloads or copying, open **Exports** in the toolbar.

## Change access for one guest

Open **Live chat → People** or **Share preview → Manage participants**. Choose the access level next to the guest. The change applies immediately across that browser’s connected tabs.

<img src="phase-6-people.png" width="375" alt="People panel showing Riley with Can chat, Sam with Read only and Alex with No chat. All three guests are online." />

| Access | Watch the live design | Read chat | Send messages, pin feedback and react |
| --- | --- | --- | --- |
| Can chat | Yes | Yes | Yes |
| Read only | Yes | Yes | No |
| No chat | Yes | No | No |
| Removed from preview | No | No | No |

**Read only** also stops typing indicators and display name changes. **No chat** closes the guest’s panel. The server stops sending messages, history, reactions, typing activity and the participant list to that guest. A guest who regains access sees messages sent after access was granted. Previously viewed or copied information cannot be recalled.

**Remove from preview** requires confirmation. It disconnects the guest’s tabs and blocks that browser’s participant from rejoining the session or using its existing download grant. Choose **Restore preview only** to allow the guest to reload the link. Chat stays disabled until you grant it separately.

## Approve new guests

With **Only approved guests**, guests can watch the design right away. Ask the person for the guest number shown on their preview, then choose **Can chat** or **Read only** for that number. A dot on **People** signals that someone is waiting. Switching to approval also restricts guests still using the open default. Individual permissions override the room default. **Chat off** pauses chat for everyone and keeps those individual settings.

Guests use anonymous browser identities. A private random key for this session associates a browser with its guest number. The shared link and editable display name do not identify the person. A different browser profile, cleared storage or unavailable browser storage can produce a new guest number. **Only approved guests** protects the conversation in this situation. If the preview link itself has reached the wrong person, revoke it and create a new session.

## Session lifetime

Chat follows the live session, including while the owner is offline. The room keeps up to 50 recent messages within a 16 KiB history budget. Each message can contain up to 500 characters. Pins contain only the template, element type and position. The service does not copy preview form entries or uploaded images into pins.

Ending, revoking or expiring the session clears the room’s messages, reactions, names and permissions. The browser stores no chat transcript. The random guest key is scoped to the room, expires within 24 hours and is removed on a connected browser when the session ends. A standard preview link, a local preview window and website exports contain no chat.

## Try it locally

Run `npm run dev:live` and open `http://127.0.0.1:8787/`. Use a separate browser profile for each guest. Two tabs in the same profile normally share a guest number. Run `npm run test:live` to exercise the live service and moderation flows against a local Worker.
