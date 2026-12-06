# Set up Homie

## Run the setup

Cloud Shell has already downloaded Homie. Tap the terminal icon on the code below to put it in
the terminal (or type it), then press Enter:

```bash
infra/setup.sh
```

When it shows a code like `ABCD-1234`, open
[github.com/login/device](https://github.com/login/device) in a new tab, type the code and tap
**Authorize**, then come back here. It takes about 10 minutes and ends with ✅ and two links.

## Switch on Google sign-in

Open the first link the script printed: **Get started** → **Google** → **Enable** → pick your
e-mail → **Save**. Then open the second link (your app) once the deploy is green.

Running `infra/setup.sh` again is always safe.
