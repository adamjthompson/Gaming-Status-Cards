# Security policy

## Reporting a problem

Please report security problems privately, through GitHub: open the
[Security tab](https://github.com/adamjthompson/Gaming-Status-Cards/security)
and choose **Report a vulnerability**. Don't open a public issue, pull request,
or discussion for it.

Include what you found, how to reproduce it (a card configuration and the
sensor state that trigger it help most), and which version you used. Reports
are handled on a best-effort basis. Once a fix is released, the advisory is
published, with credit to you unless you'd rather not.

A problem in the sensors' data itself may belong to
[Gaming Status](https://github.com/adamjthompson/Gaming-Status/security).
Reporting it here is fine too.

## Supported versions

Only the latest release gets fixes. Update before reporting, if you can.

## What's in scope

- How the cards display data from Home Assistant: game titles, player names,
  achievement text, and images, which come from outside services and the
  Gaming Status Agent.
- The actions cards can take, such as the Game Management Card changing play
  history.
- The card configuration and the visual editor.

Not in scope: problems in Home Assistant's frontend or HACS themselves, and
anything that needs someone who can already edit your dashboards.
