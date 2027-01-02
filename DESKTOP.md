# Resume Ai Desktop

Resume Ai Desktop opens the existing local web app in an Electron window. The
packaged app uses Next.js production standalone output and Electron's bundled
Node runtime. It does not need a separately installed Node.js runtime.

## Run locally

Install the project dependencies first, then run:

    npm run desktop:dev

This starts the existing Next.js UI in development mode and opens it in an
Electron window. The regular npm run ui command remains available and still
opens the web UI in the default browser.

## Build and package

Install the Playwright Chromium browsers once if they are not already present:

    npx playwright install chromium

Then run:

    npm run desktop:build
    npm run desktop:dist

desktop:build makes a standalone Next.js production build in
web/.next-desktop. It does not change the normal web build or web start
behavior. desktop:dist builds packages for the current platform into release/.
Set CAREER_OPS_DESKTOP_OUTPUT to choose another output folder.

The package includes the Playwright Chromium revisions installed for this
project. This supports local PDF and browser workflows without relying on a
browser cache on the target Mac. Builds are unsigned and not notarized unless
signing credentials and notarization are configured separately.

## Data and migration

Resume Ai Desktop stores its default data in:

    ~/Library/Application Support/Resume Ai

On first launch, choose Import existing data and select your checkout or data
folder. Resume Ai copies the user files to Application Support, leaves the
source untouched, skips identical files, and stops before copying if a
destination file differs. Resolve any reported conflict before retrying.

At runtime CAREER_OPS_ROOT and CAREER_OPS_DATA_DIR take precedence over the
default data directory. Import also follows a .career-ops-data marker in the
selected checkout.

Existing installations of Career Ops are detected on first launch. User files
are copied from the old Application Support folder to Resume Ai, without
overwriting conflicts. A custom data root remains in use. The old folder is
left untouched.

## Troubleshooting

- If the app reports that the web server is missing, run npm run desktop:build
  and then package again.
- If the build reports that Chromium is missing, run npx playwright install chromium.
- If the app cannot start its local server, check the startup dialog for the
  server output. Resume Ai chooses a free loopback port and only binds to
  127.0.0.1.
- If a data conflict stops import, compare the checkout and Application
  Support files and decide which file should be kept. The migration never
  replaces or removes either copy.

## Future releases

Build on the target platform with npm run desktop:dist. See
[desktop CI/CD](docs/DESKTOP-CI.md) for the supported GitHub Actions targets and
release process.
For a public release, configure a Developer ID Application certificate and
Apple notarization credentials, then verify Gatekeeper behavior on a clean Mac.

## Creating a disk image with macOS tools

If electron-builder cannot download its disk image tools, build the app with
`electron-builder --config electron-builder.config.cjs --mac --arm64 --dir`
after running `npm run desktop:build` and `node electron/prepare-runtime.mjs`.
Copy the resulting `release/mac-arm64/Resume Ai.app` into an empty staging
folder and add an Applications shortcut. Then run:

    ln -s /Applications staging/Applications
    hdiutil makehybrid -hfs -hfs-volume-name 'Resume Ai' -o uncompressed.dmg staging
    hdiutil convert uncompressed.dmg -format UDZO -o Resume-Ai-arm64.dmg
    hdiutil verify Resume-Ai-arm64.dmg

The staging folder must contain the built app. Use a signed app when preparing
a public release. A local ad hoc signature does not provide Developer ID trust.
