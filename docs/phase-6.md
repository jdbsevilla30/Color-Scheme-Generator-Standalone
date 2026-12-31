# Phase 6 · Live Preview chat

Use **Share preview** for a temporary conversation about a design. Use [project comments](phase-5.md) for feedback that should stay with a saved project.

## Start a conversation

1. Open **Share preview** in the website editor, enable **Live Preview** and enter your display name.
2. Choose **Session chat**. **Open to all guests** is the default for new sessions. Anyone who can open the live preview can see recent messages. For a limited group, select **Only approved guests** before sharing the link. **Chat off** keeps the session focused on the preview.
3. Choose **Start session**, then **Copy live preview link**. Send it to your guests. An optional session password in **Advanced settings** controls entry to the preview.
4. Choose **Done**. When chat is enabled, **Live chat** opens automatically in the editor. Guests enter a name and any required password before choosing **Join session**. Chat opens for them as soon as they have access.

Press Enter to send a message or Shift+Enter for a new line. The smile button adds, changes or removes your reaction. Open **Pin to preview** to click a heading, button, card or another element. You can also choose an element from the list using the keyboard. Select a pin in chat to highlight that element. If the host switches templates, the pin points back to the original template and stays unavailable until it returns.

## Names and chat history

Everyone needs a display name, even with chat off. Choose a name up to 24 characters long that nobody else in the session uses. The app adds **(Host)** or **(Guest)** after each name.

Guests can change their name under **Live chat → People**. If chat is unavailable, select the pencil beside your name in the preview toolbar. Choose **Save name** to update all your tabs. Earlier messages keep their original names. Chat history records the change, for example “Jd (Guest) changed their name to John Dave Sevilla (Guest).”

If you have no chat access when you rename yourself, only the host can see that change in chat history.

## Leave and rejoin

Choose **Leave session** in the preview toolbar to disconnect this tab and clear its preview and chat. The host and other viewers can continue. Choose **Rejoin session** or reopen the original invitation link, even after closing the tab.

While the session is active, the same browser profile normally restores your name, guest number, chat access and available history. Enter the password again if the session requires one. Leaving does not undo a host’s restrictions. An ended, revoked or expired session needs a new link.

## View the shared website

The website fills the space below the toolbar and adapts to your window as you resize or rotate the device. Select **Hide preview toolbar** to use the whole screen. The arrow at the top center brings the toolbar back.

<img src="phase-6-viewport.png" alt="Shared Field Day Forum preview filling the window below a toolbar with chat, device size, theme, leave session and expand controls." />

Choose **Match editor** to follow the host’s current desktop, tablet, mobile or 1080p preset. Choose **Fit window** to return to your own screen size. When the host allows downloads or copying, open **Exports** in the toolbar.

## Change access for one guest

Open **Live chat → People** or **Share preview → Manage participants**. Choose the access level next to the guest. The change applies immediately across that browser’s connected tabs.

<img src="phase-6-people.png" width="375" alt="People panel showing Riley with Can chat, Sam with Read only and Alex with No chat. All three guests are online." />

| Access | Watch the live design | Read chat | Send messages, pin feedback and react |
| --- | --- | --- | --- |
| Can chat | Yes | Yes | Yes |
| Read only | Yes | Yes | No |
| No chat | Yes | No | No |
| Removed from preview | No | No | No |

**Read only** also stops the guest from sending typing indicators. **No chat** closes the guest’s panel. The server stops sending messages, history, reactions, typing activity and the participant list to that guest. A guest who regains access sees messages sent after access was granted. Previously viewed or copied information cannot be recalled.

**Remove from preview** requires confirmation. It disconnects the guest’s tabs and blocks that browser’s participant from rejoining the session or using its existing download grant. Choose **Restore preview only** to allow the guest to reload the link. Chat stays disabled until you grant it separately.

## Approve new guests

With **Only approved guests**, guests can watch the design after joining. Match their name and guest number in **People**, then choose **Can chat** or **Read only** to open their chat panel. A dot on **People** signals that someone is waiting. Switching to approval also restricts guests still using the open default. Individual permissions override the room default. **Chat off** pauses chat for everyone and keeps those individual settings.

A private random key for this session associates a browser with its guest number. A display name does not verify a person’s identity. A different browser profile, cleared storage or unavailable browser storage can produce a new guest number. **Only approved guests** protects the conversation in this situation. If the preview link itself has reached the wrong person, revoke it and create a new session.

## Session lifetime

Chat follows the live session, including while the host is offline. The room keeps up to 50 recent entries, including name changes, within a 16 KiB history budget. Each message can contain up to 500 characters. Pins contain only the template, element type and position. The service does not copy preview form entries or uploaded images into pins.

Ending, revoking or expiring the session clears the room’s messages, reactions, names and permissions. The browser stores no chat transcript. The random guest key is scoped to the room, expires within 24 hours and is removed on a connected browser when the session ends. A standard preview link, a local preview window and website exports contain no chat.

## Try it locally

Run `npm run dev:live` and open `http://127.0.0.1:8787/`. Use a separate browser profile for each guest. Two tabs in the same profile normally share a guest number. Run `npm run test:live` to exercise the live service and moderation flows against a local Worker.
