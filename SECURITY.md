# Security

Please do not open an issue for a security hole. Report it in private: **Security > Report a vulnerability** on
[the page of this repository](https://github.com/alienmind/strdltn/security/advisories/new).

Say what somebody could do with it, how to repeat it, and which version you saw it in. The newest release gets the fixes.

## What to know

- A song is a program. Playing a song runs its code, as on strudel.cc. A song from a link never plays by itself.
- In the full web editor a song that plays can read the songs kept in that browser. The player at
  [play.strdltn.com](https://play.strdltn.com) keeps none.
- Where the web editor works with GitHub, a song that plays can also use the repositories you opened for the editor, until you
  sign out or the 12 hours are over. It can add commits, and cannot remove any.
