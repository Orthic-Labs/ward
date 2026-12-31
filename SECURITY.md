# Security

## Report privately

Email hello@orthiclabs.com. Do not put exploitable details, credentials or vault data in a public issue. Include the commit, steps that use synthetic data, what you expected and what happened.

## Supported versions

Ward is not released. Fixes target `main`. The cryptography review is not done: use only synthetic data.

## Cloudflare set-up

The web app is static. It has no relay to Cloudflare: `/api/cf-setup/*`, which earlier versions used, is gone. When you connect Cloudflare during sign-up:

- Cloudflare asks you to allow Ward, and sends your browser back with a one-time code. Ward's account service exchanges that code, creates your sync Worker and its storage in your Cloudflare account, and then revokes the permission, also when the set-up fails.
- If Cloudflare does not confirm the revocation, the service keeps the permission in memory only, so that you can try the revocation again. You can also remove it in the Cloudflare dashboard.
- The account service never receives your master password, your recovery code, your vault keys or readable vault content.

## Licence

Ward is licensed under the Apache License 2.0 (see [LICENSE](LICENSE)), provided without warranty.
