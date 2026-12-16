# Fileflip privacy

Fileflip processes conversions on your computer. It has no account, analytics service or document upload service. Installation and dependency checks can contact software registries. A cloud-synced input or output directory may be uploaded independently by your sync software.

## What stays on the device

- Converted files remain beside the first input, or in Downloads when a pasted screenshot comes first. They remain until you remove them. Outputs can retain metadata. PDF compression is not redaction.
- Fileflip remembers the image size limit. The desktop launcher no longer records filenames. Older Linux installations may have a local history at `~/.cache/fileflip.log`. Upgrading the source alone does not replace an already installed GNOME script. Re-run `fileflip setup` to update it.
- The system clipboard is shared with other applications and may have history or sync enabled. Fileflip reads clipboard data on paste. Copying places file references on the clipboard.
- Pasted images, temporary Office files and per-job LibreOffice profiles use private directories under `~/.fileflip/scratch`, Windows LocalAppData, or the LibreOffice Snap's common directory. Normal cleanup happens when the popup closes or the job finishes. Later starts retry cleanup of abandoned jobs. Cleanup is not secure erasure.
- External programs such as LibreOffice, the file manager and the operating system may retain their own logs, backups, thumbnails or recent files.

## Phone sharing

Only **Phone** starts a local HTTPS service. Anyone on the permitted network with the QR link can request the selected documents. Keep the QR private. A private network address does not establish that the Wi-Fi is trusted.

The certificate is generated for the session. On the computer, hover over the QR code for its SHA-256 fingerprint. Compare it with the fingerprint in the phone's certificate details before trusting the connection. If the phone cannot show the certificate, the fingerprints differ, or the network is untrusted, cancel the transfer. Never install a root certificate for Fileflip.

Each download link is spent when a request starts, including a preview request. Generate a new QR code if a download fails. Dismiss the QR, go back, minimize, or close to stop sharing. Links expire after ten minutes at most. Copies already downloaded and browser history remain on the receiving device.
