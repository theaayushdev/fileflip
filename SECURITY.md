# Fileflip security

Report suspected vulnerabilities privately through the repository's **Security → Report a vulnerability** feature if enabled. If it is unavailable, ask the maintainer for a private channel without disclosing the issue publicly. Include the version, operating system, impact and steps using synthetic files. Do not attach real identity documents, clipboard contents, QR codes, download links or private keys.

## Boundaries

Use the latest reviewed build. The popup runs in an isolated Electron renderer. It permits the local main frame to request operations on its selection or last output. The conversion worker runs with your user permissions. It is a separate process, not a security sandbox. Treat untrusted documents with care. Header, archive and size checks cannot rule out malicious document content. Keep Electron, Node, LibreOffice and conversion libraries up to date.

Conversion jobs have a three-minute timeout, a 512 MiB JavaScript heap setting, input and rendering limits, and cancellation via Escape. Native image libraries, WebAssembly and LibreOffice consume additional memory. A failed or cancelled job can leave a partial output. Review the result before submitting documents. See [privacy details](PRIVACY.md).

## Release checks

Run `npm ci`, `npm test` and `npm audit --omit=dev` before release. Review the generated packages and test the installed app on each target OS. Never disable the sandbox to make a release work. Keep signing keys outside the repository. See [release instructions](docs/release.md).
