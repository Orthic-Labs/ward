# From nothing to a working vault, and how each step is tested

Written 30 December 2026, after Adrian walked into it on a real iPhone. A step counts as working only when somebody or
something has gone through it on the real site, server and device. "Seen" says by whom.

## The path of a new person, from the iPhone

| # | The person sees | They do | Next | Today | Seen on the real thing |
| --- | --- | --- | --- | --- | --- |
| 1 | Ward's first screen | **Get started** (new) or **Sign in** | 2 or R1 | Missing: only Sign in, Pair, Forgot | Adrian: the old screen |
| 2 | The website in a sheet: create your account | Google, passkey or email | 3 | On the site; the app never leads to it | Google: Adrian |
| 3 | Choose your master password | Type it twice | 4 | On the site at `/start` | No |
| 4 | Save your recovery code | Save the sheet, tick the box | 5 | On the site | No |
| 5 | Connect Cloudflare: what it is, that it is free, why Ward needs it | **I have an account** or **Make one** | 6 | A button only; nothing for a person without an account | No |
| 6 | Cloudflare's own page | Allow | 7 | Never run with a real account | No |
| 7 | Setting up your vault, step by step | Wait | 8 | On the site; each failure has a retry | No |
| 8 | Your vault is ready | Nothing: the sheet closes by itself | 9 | Missing: it ends in the browser's vault | No |
| 9 | Ward on the iPhone: one field | The master password | 10 | Built | No: stopped at "no vault yet" |
| 10 | Turn on Face ID, then AutoFill | Allow, or later | 11 | Face ID follows the unlock; AutoFill is a line in Settings | No |
| 11 | Your vault, empty | **Import** or **Add a login** | end | Add a login only; no import on the phone | No |

## The other ways in

| Case | Should happen | Today |
| --- | --- | --- |
| R1. Has a vault, new iPhone | Sign in, back at once, master password | An extra question after signing in |
| R2. Has an account, no vault | Sign in, then steps 3 to 9 in the same sheet | Dead end: "This account has no vault yet" |
| R3. Closed the sheet half way | Get started goes on where they stopped | The site keeps the place; not tried from the app |
| R4. Wrong master password | One red sentence, try again | Built and tested in the core; not on a phone |
| R5. Forgot the master password | Cloudflare, recovery code, new password, new code | Screens built; never run |
| R6. No connection, or the server is down | Say so, offer to try again | Words exist; not tried |
| R7. Starts on the computer | The same steps in the browser, then master password | Sign-in built; sign-up is a link |

## The check for each step

One run, `first-run`, in this order, on the real site with a throw-away account and a throw-away Cloudflare account. It
stops at the first step that fails, keeps a picture of every screen and the time each step took.

| Part | Runs | Passes when |
| --- | --- | --- |
| A. Site, steps 2 to 8 | A real browser at 390 x 700, before every site release | The vault exists in the throw-away Cloudflare account and opens again |
| B. iPhone, steps 1, 9 to 11 | Adrian's iPhone, before every TestFlight build | A login added on the phone shows in the browser, and one from the browser on the phone |
| C. R1 to R7 | Same two places | Each ends where the table says; no screen without a way on |
| D. Speed | Same run | From the tap to the first field under 1 second |

No build goes to a tester, Adrian included, before A and B are green. What a tool cannot tap on an iPhone is done by hand
and written down as done by hand.

Blocked now: A needs one throw-away Cloudflare account, which only Adrian can create. The rest can be built without it.
