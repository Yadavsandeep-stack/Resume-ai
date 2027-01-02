# Resume Ai desktop CI/CD

The `Resume Ai Desktop` GitHub Actions workflow verifies changes on pull requests
and pushes to `main`. It builds installers on native runners for macOS (Apple
Silicon and Intel), Windows (x64), and Linux (x64 and ARM64). Manual runs are
available from the Actions tab. GitHub Actions downloads are ZIP containers.
For direct downloads, use the assets on the versioned GitHub Release.

The release includes macOS `.dmg`, Windows `.exe`, and Linux `.AppImage`, `.deb`,
and Arch Linux `.pkg.tar.zst` packages. Each file includes the version and
architecture in its name. Linux packages are built for x64 and ARM64.

## Releases

1. Update the root `package.json` version and run `npm install --package-lock-only`
   to update `package-lock.json`. Commit both files with the release changes.
2. Merge the changes into `main` and confirm the workflow succeeds.
3. Create and push a matching tag, for example `v2.0.0` for version `2.0.0`.
   The workflow builds every target and creates a GitHub Release with the files
   and generated release notes after all builds succeed.

```sh
git switch main
git pull --ff-only origin main
git tag v2.0.0
git push origin v2.0.0
```

Use the version in `package.json` in place of the example. A tag whose version
does not match fails verification. A manual run or a push to `main` produces
artifacts without publishing a release. Installers are unsigned unless separate
platform signing arrangements are provided. Existing upstream workflows remain
in the repository and may run independently.

## Local builds

Use Node.js 24 and npm. On the target operating system and architecture run

```sh
npm ci
npm ci --prefix web
npx playwright install chromium
npm run desktop:dist
```

Installers are written to `release/`. To run individual stages, use
`npm run desktop:build`, `npm run desktop:prepare`, and
`npm run desktop:package`. Packaging uses the current platform by default.

## Git version control

Work on a branch, commit the intended project files, and push the branch to
`origin`. Open a pull request on GitHub to merge into `main`.

```sh
git switch -c feature/my-change
git add <files-to-commit>
git commit -m "Describe the change"
git push -u origin feature/my-change
```

The root and web lockfiles are tracked for repeatable installs. Keep personal
CVs, application data, local environment files, and build outputs out of commits.

## Feature checks

CI launches each packaged desktop app with a temporary data folder and checks
navigation, CV saving, profile and portal settings, appearance, schedules,
pipeline status, documents, templates, follow-ups and diagnostics. The browser
flow job also exercises the existing UI suites against a production web build.
The fixtures contain fictional data. Live AI providers and external job sites
require their own credentials and are not exercised by these offline checks.

Run the packaged checks after building the desktop app

```sh
npm run desktop:dist
node --test tests/desktop-packaged.test.mjs
```

On Linux, run the test under `xvfb-run -a` when no display is available.
