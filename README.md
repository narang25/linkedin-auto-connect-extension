# 🔗 LinkedIn Auto Connect – Chrome Extension

**⚠️ EDUCATIONAL USE ONLY** - This extension is for learning and research purposes. Use responsibly and comply with LinkedIn's Terms of Service.

Automatically send **Connect** or **Follow** requests to people on LinkedIn with configurable limits.

---

## ⚠️ Important Legal Disclaimer

This extension is provided for **educational and research purposes only**. Users are solely responsible for compliance with:
- LinkedIn's Terms of Service
- Applicable laws and regulations  
- Professional networking ethics

**Use at your own risk.** The authors are not responsible for any account restrictions, bans, or other consequences.

---

## ✨ Features

- **Connect or Follow** – Choose which action to perform
- **Configurable Limit** – Set a limit (1–100) to control how many requests to send
- **Adjustable Delay** – Set delay between requests (1–10 seconds) to mimic human behaviour
- **Optional Note** – Add a personalized note with connection requests
- **Progress Tracking** – Real-time progress bar with sent/skipped/failed counts
- **Stop Anytime** – Immediately stop the process with one click
- **Settings Saved** – Your preferences are remembered between sessions
- **Smart Filtering** – Avoids already-connected profiles and handles LinkedIn's 2025/2026 UI

---

## 🚀 How to Install

### Option 1: Download from GitHub
1. Download or clone this repository
2. Extract to a folder on your computer

### Option 2: Manual Installation
1. Open **Google Chrome**
2. Go to `chrome://extensions/`
3. Enable **Developer mode** (toggle in the top-right corner)
4. Click **"Load unpacked"**
5. Select the extension folder
6. The extension icon will appear in your toolbar! 🎉

---

## 📖 How to Use

1. **Navigate to LinkedIn** – Go to a **people search results page**
2. **Click the extension icon** in the Chrome toolbar
3. **Configure your settings:**
   - Choose **Connect** or **Follow**
   - Set the **limit** (e.g., 30)
   - Set the **delay** between requests (recommended: 2-4 seconds)
   - Optionally **add a note** for connection requests
4. Click **▶ Start**
5. Watch the progress in the popup
6. Click **⏹ Stop** at any time to pause

---

## ⚠️ Responsible Use Guidelines

- **Daily Limits:** Stay under 30-40 requests per day
- **Weekly Limits:** LinkedIn restricts weekly invitations
- **Spacing:** Wait between sessions to avoid restrictions
- **Quality over Quantity:** Focus on relevant connections
- **Personal Notes:** Add meaningful messages when possible
- **Respect Boundaries:** Don't spam people

## 🛠️ Troubleshooting

- **No buttons found?** Make sure you're on a LinkedIn people search page
- **Extension not working?** Reload the page and try again
- **Console errors?** Check browser developer tools for debug info
- **Account restricted?** You may have hit LinkedIn's limits
- This extension works best on:
  - LinkedIn Search results pages (`/search/results/people/`)
  - "My Network" page (`/mynetwork/`)
  - "People You May Know" suggestions

---

## 🛠 Project Structure

```
linkedin autorequest sender/
├── manifest.json       # Chrome extension manifest (MV3)
├── popup.html          # Extension popup UI
├── popup.css           # Popup styles
├── popup.js            # Popup logic & event handling
├── content.js          # Content script – runs on LinkedIn pages
├── content.css         # Styles injected into LinkedIn
├── icons/              # Extension icons
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── README.md           # This file
```

---

## 📝 License

Personal use only. Not affiliated with LinkedIn.
