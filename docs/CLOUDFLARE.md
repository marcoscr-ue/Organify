# Organify Packages on Cloudflare Pages

The repository contains the source code and translations. Cloudflare Pages publishes only the generated files in `catalog/dist`. The client downloads the index when opening the globe and the JSON file when installing or updating a language. These files are public. Do not add Supabase keys, credentials, or user data to the catalog or to Pages environment variables.

## 1. Prepare GitHub

From the root of the repository, run `node catalog/build.mjs` and `corepack pnpm test`. Verify that the [catalog directory in main](https://github.com/marcoscr-ue/Organify/tree/main/catalog) already contains `build.mjs`, `_headers`, and `languages/v1/es.json` before selecting that branch for Pages. The first deployment requires these changes to be present in GitHub. Integrate your work branch via the standard pull request workflow. You do not need to publish an app version for Pages to read the catalog.

## 2. Link Cloudflare and GitHub

1. Go to [Cloudflare](https://dash.cloudflare.com/). In **Workers & Pages**, choose **Create application**. Below, follow **Get started** or **Continue to Pages** and select **Import an existing Git repository**.
2. Choose **GitHub**. Authorize the **Cloudflare Workers & Pages** app with your account. Install it in **marcoscr-ue** and restrict access via **Only select repositories** to **Organify**. If it's already installed, check [your GitHub installations](https://github.com/settings/installations) and add the repository to its configuration.
3. Select **marcoscr-ue/Organify** and click **Begin setup**. Configure the table fields and click **Save and Deploy**.

| Field                  | Value                            |
| ---------------------- | -------------------------------- |
| Project name           | `organify-packages` if available |
| Production branch      | `main`                           |
| Framework preset       | `None`                           |
| Root directory         | `catalog`                        |
| Build command          | `node build.mjs`                 |
| Build output directory | `dist`                           |

The output path is interpreted relative to the selected root directory. The builder uses only Node.js. The Pages project does not require a custom domain, GitHub deployment tokens, or access to Supabase.

4. In **Settings → Build → Build watch paths**, replace the global inclusion pattern with `catalog/*` to prevent deployments when editing other parts of the monorepo. Leave exclusions empty. In **Branch control**, you can disable preview views if you only want to deploy production.
5. Open the project's permanent URL. It should display **Organify Packages**. The **Language catalog v1** link should show the JSON index with `de`, `en-GB`, `zh-CN`, `es`, `fr`, and `pt-BR`, including the revision, byte count, and SHA-256 hash for each package. Do not use a specific build's temporary URL.

Cloudflare references on [Git integration](https://developers.cloudflare.com/pages/get-started/git-integration/), [GitHub permissions](https://developers.cloudflare.com/pages/configuration/git-integration/github-integration/), [route filters](https://developers.cloudflare.com/pages/configuration/build-watch-paths/) and [headers](https://developers.cloudflare.com/pages/configuration/headers/).

## 3. Connect PWA, Windows, and Android

1. In [Organify's Actions environment variables](https://github.com/marcoscr-ue/Organify/settings/variables/actions), select **New repository variable**. You can also access it from **Settings → Secrets and variables → Actions → Variables**.
2. Enter `VITE_LANGUAGE_CATALOG` as the name and the stable URL followed by `/languages/v1/` as the value. If you received the suggested name, it will be `https://organify-packages.pages.dev/languages/v1/`. Replace the domain if different. Do not include `index.json`. This is a [build-time public variable](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-variables).
3. Save the variable, open the [catalog check workflow](../.github/workflows/check-catalog.yml) in GitHub Actions and select **Run workflow** on `main` after deployment completes. The workflow verifies HTTPS, CORS, content type, revision, size, and integrity against the same code that generated the catalog.
4. Build the three clients using the standard publishing workflows once the variable is configured. A pre-built binary retains its previous URL. With the stable domain, subsequent translation revisions are published when changes to the catalog are integrated into `main`.

## 4. Verify from PowerShell

From the same deployed version, replace the example domain with the assigned one.

```powershell
$env:VITE_LANGUAGE_CATALOG = "https://organify-packages.pages.dev/languages/v1/"
node catalog/build.mjs
node catalog/check.mjs
corepack pnpm dev
```

The session variable can also be defined in `apps/web/.env.local` for development. In a new English installation, open the globe and verify the request to `index.json`. Install Spanish, verify the request to `es.json`, and reopen the app. To verify offline startup, use a production build with the service worker active. See [Languages](IDIOMAS.md) to test migration.

If the index returns HTML or 404, check the branch, root, output directory, and URL. If CORS is missing, verify that Pages received `_headers` at the output root and that there is no authentication screen blocking access to the JSON files. If the hash differs, compare the deployed commit with the one used by the checker and wait for the deployment to complete.
