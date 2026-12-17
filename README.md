# Work hours

- `website/`: the public, read-only site for GitHub Pages
- `admin/`: your private editor, which stays on your PC

## Run the admin app on Windows
1. Unzip the project to a permanent folder, such as `Documents\work-hours`.
2. Double-click `admin\index.html`. It opens in your browser. Nothing to install.

Entries are stored in that browser's localStorage. Always use the same browser, and do not move the folder. Clearing browser data or using a private window can lose entries, so export regularly as a backup.

## Locations and pay
Add locations in the admin app under **Lokacije in urne postavke**, each with a day and night rate in €/h. Then pick one in each entry. Time from 22:00 to 06:00 is paid at the night rate. Earnings are hours times rate, with no other supplements or deductions.

Each entry keeps the rates it was saved with. When you edit a location, choose OK to update its old entries too.

## Add, edit and delete
- **Add:** fill in date, start, end and description, then click **Add entry**. Hours are calculated for you. An end time earlier than the start means the shift ends the next day. Enter the date the shift started.
- **Edit:** click **Edit**, change the fields, then click **Save changes**.
- **Delete:** click **Delete** and confirm.
- **Sort:** click the **Date** column heading.

## Export and import
- **Export JSON** downloads `hours.json`. If your Downloads folder already has one, the browser may name it `hours (1).json`. Rename it to `hours.json` before uploading.
- **Import JSON** loads a file and **replaces** all entries in the admin app (it does not merge). Invalid files are rejected and nothing changes.

## Publish on GitHub Pages
1. Create a **public** repository on GitHub.
2. Choose **Add file > Upload files** and upload all the files *inside* `website` (not the folder itself) to the repository root. Commit.
3. Open **Settings > Pages**. Under **Build and deployment**, choose **Deploy from a branch**, then branch `main` and folder `/ (root)`. Save.
4. After a few minutes the address appears on that page, usually `https://USERNAME.github.io/REPOSITORY/`.

Everything you publish, including descriptions, is visible to anyone. Do not include private or client-sensitive details.

## Update the site
1. On GitHub, download the current `hours.json` if the admin app may be out of date.
2. Import it, make your changes, then click **Export JSON**.
3. Upload the new `hours.json` to the repository root and commit. It replaces the old one.
4. Wait a few minutes and reload the site.

Note: opening `website\index.html` directly from your PC shows a loading error, because browsers block reading `hours.json` from a local file. It works on GitHub Pages.
