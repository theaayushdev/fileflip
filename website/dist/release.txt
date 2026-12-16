# Release process

Build only from a reviewed checkout with the lockfile. Run the checks in SECURITY.md and inspect the artifacts before distribution. Release automation never uploads a file or signs it on its own.

## Linux x86-64

Run `npm run build:deb` on Linux with an official Node distribution, Bash and dpkg-deb. The script stages a clean production install in a temporary directory, bundles the Node executable and license, and packages Electron's sandbox helper as root-owned mode 4755. Inspect with `dpkg-deb --contents dist/*.deb`. Test installs on a disposable target system. Never grant setuid to a helper in a user-writable project. The installed path is /opt/fileflip. Run `fileflip setup` as the desktop user for the optional Nautilus integration.

## Windows x64

On Windows use the official Node distribution, Inno Setup 6 and Windows SDK SignTool. Put ISCC.exe and signtool.exe on PATH. Select a trusted code-signing certificate already available in the user's certificate store. From the repository root run:

```powershell
./scripts/build-windows.ps1 -Thumbprint $env:FILEFLIP_SIGNER_THUMBPRINT
```

The build checks the installer signature and expected signer after timestamping. Any error means the file must not be distributed. Test installation, Explorer integration, clipboard, tray, conversions and removal on Windows before release.

## Signed updates

Use an Ed25519 release key kept outside the project. Publish its public key and fingerprint through a trusted independent channel before providing any downloads. For each finished package, run the signing script on the signing host with OpenSSL 3. On Windows sign the installer with Authenticode first.

```sh
scripts/sign-release.sh "$package" "$private_key"
fileflip verify "$package" "$package.sig" "$trusted_public_key"
```

The detached signature covers the binary SHA-256 digest. Verify using a previously trusted installation and a local pinned publisher key. Check the package name, target OS and expected newer version separately. A valid signature alone does not prevent rollback. Install manually only after these checks. There is no automatic update server or background download.
