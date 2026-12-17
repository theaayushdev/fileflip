# Fileflip website

From the repository root, run `python3 -m http.server 6712 --bind 127.0.0.1 --directory website/dist` and open [localhost](http://127.0.0.1:6712/).

Serve the `dist` directory with a static web server. There are no build dependencies, analytics scripts or remote fonts. The interactive preview offers precomputed PDF, DOCX, JPG, JPEG, PNG and WebP conversions of Field Notes, generated using Fileflip 0.1.0. No user file is read. Inter is included under the SIL Open Font License. The layout uses the regenerated lunar scene at dist/lunar.webp.

## Updating the download

The ZIP contains the tracked project snapshot at 12080cc from the private repository, without Git history. Keep the site private until this source is approved for publication. For a new release, review the commit contents, generate an archive from the repository root with `git archive --format=zip --prefix=fileflip/ HEAD -o website/dist/fileflip-0.1.0.zip` (the website is excluded via .gitattributes), and replace the downloadable ZIP. Refresh version labels, file size, checksum and links in index.html and remove the old download. Test the commands in a fresh directory. GitHub links require repository access until the project is public.
