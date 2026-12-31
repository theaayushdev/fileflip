# Fileflip website

From the repository root, run `python3 -m http.server 6712 --bind 127.0.0.1 --directory website/dist` and open [localhost](http://127.0.0.1:6712/).

Serve the `dist` directory with a static web server. There are no build dependencies, analytics scripts or remote fonts. The interactive preview offers precomputed PDF, DOCX, JPG, JPEG, PNG and WebP conversions of Field Notes, generated using Fileflip 0.1.0. No user file is read. Inter is included under the SIL Open Font License. The layout uses the regenerated lunar scene at dist/lunar.webp.

When the site has its final address, add `<meta property="og:image" content="https://YOUR-DOMAIN/lunar.webp">` to the `<head>` of index.html (link previews need an absolute URL) and set the address as the GitHub repo's homepage.

## Updating the download

The download button links to the ZIP attached to the GitHub Release (v0.2.0). Don't commit ZIPs to the repo: each one stays in the Git history forever. For a new release, review the commit contents, then from the repository root build the archive outside the repo with `git archive --format=zip --prefix=fileflip/ HEAD -o /tmp/fileflip-X.Y.Z.zip` (the website is excluded via .gitattributes) and attach it with `gh release create vX.Y.Z /tmp/fileflip-X.Y.Z.zip`. Refresh the version labels, file size, checksum and download link in index.html. Test the commands in a fresh directory. GitHub links require repository access until the project is public.

## Contact

[theaayushdev07@gmail.com](mailto:theaayushdev07@gmail.com)
