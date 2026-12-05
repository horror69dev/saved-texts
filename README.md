# SavedTexts

A [Vencord](https://github.com/Vendicated/Vencord) userplugin that adds a button to the chat bar. It opens a popup with your saved texts, so you can reuse messages you write often.

## Features

* Search through titles and contents
* Mark texts as favorites
* Give every text a title
* Reorder texts with drag and drop
* Preview of the full text (can be turned off in the plugin settings)
* Save a message via right click or the three dots menu
* Save the text you are currently typing from the popup
* Export and import your saved texts as a JSON file in the plugin settings

## Installation

You need Vencord built from source ([guide](https://docs.vencord.dev/installing/custom-vencord/)).

```powershell
cd src/userplugins
git clone https://github.com/YOUR_USERNAME/vencord-saved-texts savedTexts
cd ../..
pnpm build
pnpm inject
```

Restart Discord, then enable **SavedTexts** under Settings, Vencord, Plugins.

## Update

```powershell
cd src/userplugins/savedTexts
git pull
cd ../../..
pnpm build
```

## Usage

* Click the bookmark icon in the chat bar to open the popup.
* Double click a text to insert it into the chat box.
* Right click a message, or use its three dots menu, and choose **Save text permanently**. Selected text is saved instead of the whole message.

## License

GPL-3.0-or-later, like Vencord.
