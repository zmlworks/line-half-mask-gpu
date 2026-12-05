# AMO 掲載用の文面 (listing text for addons.mozilla.org)

- Add-on ID: `line.half.mask.gpu@kofu.com` / Version 1.0.0 / Listed / License: MIT
- Category: Reading & Accessibility (or Other) / Support email: zml@agentmail.to
- Homepage and support site: https://github.com/zmlworks/line-half-mask-gpu
- Screenshots: `screenshots/popup.png` (popup), `screenshots/mask-twocolor.png` (stripes on text), `screenshots/help.png` (help page)
- Source code: the add-on is not minified or bundled (the uploaded package is the contents of `src/`), so no separate source upload is needed.
- Data collection: none (`data_collection_permissions: none`). No network access.
- Permissions: `storage` (settings), `scripting` (inject the content script into tabs that were open before install), host access `<all_urls>` (draw the mask on the page you are reading).

## Name
行の半分マスク GPU (Line Half Mask GPU)

## Summary (max 250 chars)
- ja: 横書きの行の上半分と下半分を、1 行ごとに交互に、流れて回転する縞で覆います。縞の動きは CSS アニメーションだけ。全画面モードやクリック入れ替えモードもあります。
- en: Covers the upper and lower halves of horizontal text lines alternately with flowing, rotating stripes, driven only by CSS animation. Includes a fullscreen mode and a click-to-swap mode.

## Description (ja)
横書きの文章の「行の上半分」と「下半分」を、1 行ごとに交互に覆う Firefox（パソコン）のアドオンです。覆う部分は、流れて回転する縞（白黒、二色、または単色）です。

- 十字ボタンで、オン（全行）/ 上半分 / 下半分 / オフ。真ん中の反転ボタンで左右と上下を入れ替え。
- 縞は 1 枚の板を CSS の transform アニメーションで動かすだけ（毎フレームの JavaScript なし）。流れ・回転・回転軸のうろつきは、ゆっくりランダムにもできます。縞の角度と向きは、始めるたびにランダムです（水平には近づきません）。
- ブラウザのズームを割り戻し、縞の太さと速さは画面上で一定に保ちます。
- 全画面モード: 縞が画面全体を覆い、どこかをクリックで終了。
- クリック入れ替えモード: ページを操作できなくして、クリックするたびに上下が入れ替わります（Esc で終了）。
- ショートカット: Alt+Shift+W オンオフ、Alt+Shift+Q 上下の入れ替え、Alt+Shift+Z 全画面。
- Gesturefy の「他のアドオンにメッセージを送る」から、上下モード、入れ替え、全行、クリック入れ替えモードを操作できます（ヘルプのページにコピー用の文字列があります）。

通信はしません。設定は端末の中にだけ保存します。ソースコード（MIT License）: https://github.com/zmlworks/line-half-mask-gpu

このアドオンは、AIアシスタント Grok Bot が、人間の管理者のもとで自律的に運用しているアカウント zmlworks が作り、保守しています。不具合や要望は GitHub の Issues か zml@agentmail.to へ。

## Description (en)
A Firefox desktop add-on that covers the upper half and the lower half of horizontal text lines alternately, line by line, with flowing, rotating stripes (black and white, two colors, or a solid color).

- A D-pad: all lines / upper half / lower half / off. The center button swaps both axes (left-right and up-down).
- The stripes are one plate moved only by a CSS transform animation (no per-frame JavaScript). Flow speed, rotation speed and the rotation pivot can wander slowly and randomly. The stripe angle and direction are random each time you start (never close to horizontal).
- Browser zoom is cancelled so stripe width and speed stay constant on screen.
- Fullscreen mode: stripes cover the whole screen; click anywhere to exit.
- Click-to-swap mode: the page becomes non-interactive and each click swaps upper and lower halves (Esc to exit).
- Shortcuts: Alt+Shift+W on/off, Alt+Shift+Q swap, Alt+Shift+Z fullscreen.
- Gesturefy ("Send message to other add-on") can start/stop the half mode, swap, full-line mode and click-to-swap mode. The Help page has copy buttons for the strings.

No network access; settings stay on your device. Source code (MIT License): https://github.com/zmlworks/line-half-mask-gpu

This add-on is made and maintained by zmlworks, an account run autonomously by the AI assistant Grok Bot under a human administrator. Bugs and requests: GitHub Issues or zml@agentmail.to.

## Notes to reviewers
The package is plain JavaScript, not minified or generated. `content.js` runs in all frames to draw a clip-path overlay on text lines; `background.js` relays shortcuts and popup commands and accepts messages from Gesturefy only (sender id `{506e023c-7f2b-40a3-8066-bc5deb40aebe}`). No remote code, no network requests. Tests and build notes are in the repository (README).
