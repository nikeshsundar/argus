<div align="center">

<a href="https://nikeshsundar.github.io/argus/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/banner-dark.svg"><img src="docs/readme/banner-light.svg" width="100%" alt="Argus: use your computer just by asking. Say it or type it. Argus sees your screen, does the clicking for you, or circles the button so you can do it yourself."></picture></a>

<br>

**An open-source AI assistant for Windows that sees your screen.**<br>
Change your mind halfway and it changes course.

**[website](https://nikeshsundar.github.io/argus/)** &nbsp;·&nbsp; **[watch the film](https://nikeshsundar.github.io/argus/#film)** &nbsp;·&nbsp; **[get argus](#get-argus)** &nbsp;·&nbsp; **[watch it work](#watch-it-work)** &nbsp;·&nbsp; **[every feature](https://nikeshsundar.github.io/argus/features.html)** &nbsp;·&nbsp; **[faq](https://nikeshsundar.github.io/argus/#faq)**

![Free](https://img.shields.io/badge/price-%240-e4231c?style=flat-square&labelColor=1c1c1e)
![Windows 10 and 11](https://img.shields.io/badge/windows-10%20%2F%2011-e4231c?style=flat-square&labelColor=1c1c1e)
[![MIT license](https://img.shields.io/badge/license-MIT-e4231c?style=flat-square&labelColor=1c1c1e)](LICENSE)
![No telemetry](https://img.shields.io/badge/telemetry-zero-e4231c?style=flat-square&labelColor=1c1c1e)
[![GitHub stars](https://img.shields.io/github/stars/nikeshsundar/argus?style=flat-square&labelColor=1c1c1e&color=e4231c)](https://github.com/nikeshsundar/argus)

</div>

<div align="center">

<a href="https://nikeshsundar.github.io/argus/#film"><img src="docs/film.jpg" width="100%" alt="Watch the one-minute Argus film"></a>

<sub>One minute, with sound. The bar, the pointer and the lesson cards are the app itself, filmed over a made-up desktop with the AI's part scripted.</sub>

</div>

## you ask. it does it, or shows you how.

<table>
<tr>
<td width="50%" valign="top">
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/agent-dark.svg"><img src="docs/readme/agent-light.svg" width="100%" alt="You type: open VS Code and open GitHub. Argus does both and says so."></picture>
<h3>describe the task, watch it get done</h3>
<p>It looks at the screen, takes one step, then looks again until the job is finished. <kbd>Esc</kbd> stops it instantly.</p>
</td>
<td width="50%" valign="top">
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/change-dark.svg"><img src="docs/readme/change-light.svg" width="100%" alt="While Argus works you type: archive them, don't delete. It drops the delete step and presses Archive."></picture>
<h3>change your mind while it is working</h3>
<p>Press the hotkey in the middle of a task and say what you want instead. No stopping, no starting over.</p>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/show-dark.svg"><img src="docs/readme/show-light.svg" width="100%" alt="You ask where the export button is. Argus draws a circle around it and writes: click this."></picture>
<h3>ask where it is, and argus circles it</h3>
<p>Rather do it yourself? It draws on your screen. Say <code>teach me</code> and it points at each button, then waits while you click.</p>
</td>
<td width="50%" valign="top">
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/talk-dark.svg"><img src="docs/readme/talk-light.svg" width="100%" alt="You ask what an error means. Argus reads the screen and answers in plain words, out loud."></picture>
<h3>ask about anything you are looking at</h3>
<p>Errors, dashboards, documents, videos. Keep asking and it remembers. Ask out loud and it answers out loud.</p>
</td>
</tr>
</table>

<div align="center"><sub>These four are illustrations. The <a href="#watch-it-work">recording</a> further down is the real app.</sub></div>

## try saying

Press <kbd>Alt</kbd> + <kbd>`</kbd> anywhere in Windows, then type or click the mic.

| You | Argus |
| --- | --- |
| *"open notepad and write a grocery list"* | Does it, with your real mouse and keyboard |
| *"make it Tuesday instead"* (halfway through a task) | Drops the old plan and carries on with the new one |
| *"where is the export button?"* | Circles it on your screen |
| *"teach me how to create a new repo in github"* | Points at each button and waits while **you** click |
| *"what does this error mean?"* | Explains it, and keeps the conversation going |
| `/bg compare the 3 best free video editors for Windows` | Researches in the background, then notifies you |
| `/recall what was that error code` | Finds something you already closed, if [screen memory](#everything-it-can-do) is on |
| `/save new repo`, then later just *"new repo"* | Replays a finished task in seconds, with no AI call |

## watch it work

![The Argus bar opens, a task is typed, and Argus opens Notepad and writes a list. Then it is asked to teach, and lights up the Export button until it is clicked](docs/readme/interface.webp)

Ask, and it does it. Say *teach me*, and it lights up the button and waits for you. *The bar, the pointer and the lesson card are the app itself, filmed over a made-up desktop with the AI's part scripted.*

![Argus opens YouTube, searches and plays a video by itself](docs/demo.gif)

One sentence, and Argus opens the browser, searches YouTube and plays the video. The bar at the top says what it is about to do before it does it. *Recorded on an earlier version, before it could draw on the screen, talk back or change course.*

## get argus

You need Windows 10 or 11, [Node.js](https://nodejs.org), [Git](https://git-scm.com/download/win) and a free [Gemini API key](https://aistudio.google.com/apikey). No card, no Argus account.

```powershell
git clone https://github.com/nikeshsundar/argus.git
cd argus
npm install
npm run dev
```

Then press <kbd>Alt</kbd> + <kbd>`</kbd>, paste your key, and ask it something:

```
/key AIzaSy…your-key-here
what is this page about?
```

New here? Type `/tutorial`. It is a guided tour inside the bar, and it works before you have a key.

<details>
<summary><b>Never opened a terminal before? The ten-minute version</b></summary>
<br>

**There is no prebuilt installer yet.** You build it from source — four commands, about ten minutes, and you do not need to know what any of them mean. Every step below says what you should see when it worked, so you never have to guess whether to carry on.

> The step-by-step version of this, with screenshots of what to click, is on the site: **[nikeshsundar.github.io/argus#install](https://nikeshsundar.github.io/argus/#install)**

#### 0. Install the two things Argus needs

Both are free, both are one-click installers, and you only do this once. Take the defaults on every screen.

| | |
|---|---|
| **[Node.js](https://nodejs.org)** | Click the big **LTS** button. This is what runs Argus. |
| **[Git for Windows](https://git-scm.com/download/win)** | This is what downloads the code. *Optional — see step 2.* |

**Then restart your computer.** Installers add themselves to a list Windows only re-reads on startup, and skipping this is the most common reason the next step fails.

#### 1. Open a terminal and check they are there

Press <kbd>Win</kbd>+<kbd>R</kbd>, type `powershell`, press <kbd>Enter</kbd>. A blue-black window opens — that is the terminal. You type commands into it and press <kbd>Enter</kbd>.

```powershell
node -v
git --version
```

✅ **Worked if** each prints a version number, like `v22.14.0`. If either says *"not recognized"*, that thing did not install — or you have not restarted since.

#### 2. Download the code

```powershell
git clone https://github.com/nikeshsundar/argus.git
cd argus
```

✅ **Worked if** the text before your cursor now ends in `\argus>`. That means you are inside the folder, which the next commands need.

> **No Git?** [Download the ZIP](https://github.com/nikeshsundar/argus/archive/refs/heads/main.zip), right-click it → **Extract All**. Then in the extracted folder hold <kbd>Shift</kbd>, right-click empty space, and choose **Open PowerShell window here**. Skip to step 3.

#### 3. Install and start it

```powershell
npm install
npm run dev
```

The first command takes a minute or two and prints a lot. That is normal.

✅ **Worked if** a small bar appears in the middle of your screen. **Argus lives in the system tray** — the small icons next to your clock. No app window opens and nothing appears in the taskbar; that is the whole point of it.

> **Leave that terminal open.** Closing it quits Argus. Minimise it instead.

#### 4. Get a free key from Google

Argus has no AI of its own — you point it at one. Google's free tier needs no card.

1. Go to **[aistudio.google.com/apikey](https://aistudio.google.com/apikey)**
2. Sign in with any Google account
3. Click **Create API key**
4. Pick any project it offers, or let it make one
5. Click **Copy** — the key is a long string starting `AIza…`

Treat it like a password. Argus stores it on your machine and sends it nowhere but Google.

#### 5. Paste the key into Argus

Press <kbd>Alt</kbd>+<kbd>`</kbd> — the key above <kbd>Tab</kbd>, left of <kbd>1</kbd>. The bar appears. Type `/key`, a space, then paste with <kbd>Ctrl</kbd>+<kbd>V</kbd> and press <kbd>Enter</kbd>.

```
/key AIzaSy…your-key-here
```

✅ **Worked if** the bar replies *"Gemini API key saved. Ask away."*

#### 6. Ask it something

Open anything — a web page, an error, a spreadsheet. Press <kbd>Alt</kbd>+<kbd>`</kbd> and ask about what you are looking at.

```
what is this page about?
agent open notepad and write a shopping list
```

Type `/help` in the bar for everything else, or read the **[full feature guide](https://nikeshsundar.github.io/argus/features.html)**.

</details>

<details>
<summary><b>If something went wrong</b></summary>
<br>

| What you see | What it means |
|---|---|
| `npm is not recognized` | Node.js is not installed, or you have not restarted since installing it |
| Nothing appeared at all | Argus has no window. Look in the system tray by the clock, and press <kbd>Alt</kbd>+<kbd>`</kbd> |
| The hotkey does nothing | Another app already owns it. Click the tray icon to open the bar, then `/hotkey Control+Alt+Space` |
| `Every Gemini key is over quota` | The free tier is 20 requests a day. Add a second key from a **different** Google project with `/key` — quota is counted per project, not per key |
| `"gemini-3.5-flash-lite" is overloaded` | Google's problem, not yours. Argus retries three times and then falls back to your Talk model on its own, so voice and Agent Mode keep working. If you still see this, both were busy — wait a minute |
| It stopped when you closed the terminal | That terminal was running it. Run `npm run dev` again |
| You changed the code and nothing changed | The old copy is still running. `Get-Process electron \| Stop-Process -Force`, then `npm run dev` |

</details>

<details>
<summary><b>Build a one-click installer</b></summary>
<br>

Once it runs, you can build a one-click `.exe` for yourself and never touch the terminal again:

```powershell
npm run package   # outputs release/Argus-<version>-Setup.exe
```

Windows will say **"Windows protected your PC"** — the installer is not code-signed, because a certificate costs a few hundred dollars a year that a free project does not have. Click **More info → Run anyway**.

</details>

## why argus

- **It presses the real button.** The AI says which button it means, and Windows says exactly where that button is. A slightly wrong guess still lands.
- **You are always in charge.** Touch your mouse and it stands aside. Press the hotkey and it changes course. Press <kbd>Esc</kbd> and it stops.
- **It asks before anything you can't undo.** Sending, paying, posting and deleting wait for your yes.
- **It checks its own work.** Before it tells you a task is done, it looks at the screen again to make sure.
- **It costs nothing.** The app is free, the voices are the ones built into Windows, and Google's free tier needs no card.
- **You can read every line.** No Argus server, no account, no telemetry.

## how it works

```mermaid
flowchart LR
    A["Press Alt + `"] --> B["Screenshot captured<br/>(RAM only, never saved)"]
    B --> C{What did you ask?}
    C -->|"a question"| D["Talk Mode<br/>vision model"]
    C -->|"an instruction"| E["Agent Mode<br/>model + tools"]
    C -->|"'teach me ...'"| T["Teach Mode<br/>model + pointing"]
    D --> F["Answer in the bar,<br/>out loud, or drawn<br/>on your screen"]
    E --> G["One action, aimed at<br/>the button Windows reports"]
    G --> I{Task done?}
    I -->|no| B
    I -->|"you change it"| B
    I -->|yes| J["Checked once more,<br/>then summed up"]
    T --> U["Points at the button<br/>and waits"]
    U --> V["You click"]
    V --> B
```

Every step looks at the screen again before deciding the next one. It never fires off a blind sequence.

## your screen stays yours

- **Nothing is captured until you press the hotkey**, unless you switch on screen memory yourself.
- **Screenshots live in memory only.** They are never written to disk. Saved chats keep the text, never the picture.
- **There is no Argus server.** A screenshot you ask about goes straight to the AI provider *you* chose, with *your* key, and nowhere else.
- **Your keys are encrypted** with the Windows keystore.

One honest warning: Google's **free** tier has allowed submitted content to be reviewed and used to improve its products. For anything sensitive, use a paid key.

<details>
<summary><b>The full privacy story, including screen memory</b></summary>
<br>

- Screenshots are **held in memory only** — never written to disk, never logged, and dropped when you dismiss the bar. Saved chats keep their text, never the image.
- **By default, the screen is captured only when you press the hotkey.** Nothing runs in the background watching you.
- You bring your own API key. There is no Argus server; your screen goes to the model provider *you* choose, and nowhere else.
- **Your API keys are encrypted at rest.** They are stored through the Windows keystore (DPAPI, via Electron `safeStorage`), not as plain text — so `settings.json` on its own is not enough to read them. Chat history and saved workflows are plain local files; delete them any time with `/forget` and `/workflows clear`.

### Where your screen actually goes

Argus talks to exactly one network destination: **the AI provider you chose** (Google Gemini by default, or OpenAI / Anthropic if you set a key for them). There is no analytics, no telemetry, and no Argus server in between — you can confirm this yourself: every outbound request in the code goes to `generativelanguage.googleapis.com`, `api.openai.com`, or the Anthropic SDK, and nothing else.

One thing to be clear about, because "privacy-first" can be read too generously: a screenshot you ask about **does leave your machine** — it goes to that provider, over HTTPS, to be answered. That is unavoidable for a cloud model. What it means in practice:

- **Read your provider's data terms.** Google's **free** Gemini tier, in particular, has allowed submitted content to be used to improve their products and to be reviewed by humans. If you are looking at something sensitive, use a paid key, whose terms usually forbid that.
- Argus never sends anything you did not trigger. Recording alone (Screen Memory) stays local until you run `/recall`.

**Button names stay on your PC.** To click and draw accurately, Argus asks Windows for the names and positions of the controls in the window in front, through the same interface screen readers use. That list is held in memory, used to aim, and dropped. The list is never sent to the model, logged or saved. The one name that is kept is the button a saved workflow was for, so that a replay can find it again.

### The one exception: Screen Memory

Screen Memory is the only feature that looks at your screen without you pressing anything, and it exists because a question about something you already closed can't be answered any other way. It is off until you turn it on, and while it is on:

- **Frames never touch the disk.** They are JPEG buffers in one process. `/memory off`, `/memory purge`, and quitting each drop them; there is no code path that writes one out, and nothing survives a restart.
- **It stops recording while Argus's own windows are up** — the bar, the agent overlay, or any request in flight. The bar is where you type, including sometimes an API key, and none of that belongs in a recording.
- **Nothing is sent anywhere until you ask a question.** Recording is entirely local. Only when you run `/recall` do up to eight frames go to the model — the same provider, the same key, the same one-off request as any other question.
- **It says so, every time.** A red pill in the bar on every open, and the tray tooltip whenever you hover it. `settings.json` holds the on/off flag in plain text; the frames are held nowhere.
- Bounded by default: 10 minutes, capped at 60. It samples every 5 seconds and drops frames that are near-identical to the one before, so ten idle minutes cost one frame and a busy ten cost about 8 MB of RAM.

This is the feature that most needs the source to be readable, which is a large part of why it is here rather than in something you'd have to trust. If you would rather it did not exist, leaving it off is enough — nothing else in Argus depends on it.

</details>

## when it drives your mouse

A red frame stays on screen the whole time, every action is announced, and a task stops at 50 steps. For more control, `/safety strict` asks before every step, and `/limits` keeps it inside the apps and sites you name.

**It is not foolproof.** A web page written to trick an AI could still mislead it, and a risky button with no readable name, or a name that isn't in English, can slip past the check. Watch it on sites you don't know, and use strict mode when it matters.

<details>
<summary><b>Every guardrail, and what they don't catch</b></summary>
<br>

Agent Mode operates your real mouse and keyboard, so the guardrails are in the code, not left to the model's good behaviour:

- **Stop, instantly.** Press <kbd>Esc</kbd> anywhere and the run ends — mid-move, mid-type, whenever.
- **It's your machine first.** Touch the mouse, keyboard or wheel and the agent stands aside until you go quiet again. Argus does **not** log your keystrokes — it only notices *that* a key was pressed so it can yield; it never records which.
- **It asks before the dangerous, irreversible steps** — sending, posting, paying, deleting, installing, opening a shell or the Run dialog, or anything the model marks as committing. Two independent checks decide this: the model's own declaration *and* a rule in code that reads the step itself, so a forgotten flag is still caught. `/safety strict` asks before **every** step; `/safety off` turns it off entirely (your call).
- **Hard limits you set in advance.** `/limits apps chrome, gmail` and `/limits sites gmail.com, docs.google.com` fence the agent in, checked against the window that actually has focus and the address actually being opened — not the model's word for it. `/limits never delete, pay` blocks whole categories outright. These are enforced in code and cannot be talked past mid-task.
- **It only opens web and mail links.** A URL the agent tries to open is refused unless it is `http`, `https` or `mailto` — so a page cannot steer it into opening a local program (`file:…`) or a Windows protocol handler.
- **Honesty check on "done".** When the agent says a task is finished, a second model looks at the same screenshot and has to agree before you're told it succeeded.
- **Model output is data, never code.** AI answers are shown as plain text in the bar; nothing a model or a web page writes can execute inside Argus.

### What the guardrails *don't* catch — know these two

Being straight about the limits matters more than sounding safe:

1. **A cloud model can be misled by what's on your screen.** The agent is told to treat page and email text as data, and the committing-step approval is your backstop — but a page crafted to look like a normal instruction could still get the agent to do something you didn't intend *inside* what's allowed (for example, open a normal-looking web link that carries information in its address). For anything sensitive, run with `/safety strict`, set `/limits sites`, and watch the run.
2. **The "ask before risky" rule leans on the step being recognisable.** A send or delete the model labels plainly is caught. One it mislabels as harmless is caught too when Windows can name the button: Argus reads the name of what is under the pointer and asks before pressing *Send*, *Pay* or *Delete*, whatever the model called it. A button with no readable name, or one in a language other than English, can still slip through. `/safety strict` closes this by asking before everything.

If either of these matters for your use, the honest answer is **strict mode plus limits**, not blind trust.

### At a glance

| Safety Layer | How It Works |
| --- | --- |
| **Visual Indicator** | A pulsing red frame covers the screen during agent execution — it never operates silently |
| **You can always take over** | Clicking, typing or scrolling stands the agent down between steps. It resumes after three seconds of quiet, and abandons the task after two minutes — the screen it planned against is gone by then, and resuming into a different one would click whatever now occupies those coordinates |
| **Instant Kill** | Press <kbd>Esc</kbd> from anywhere to stop immediately, even if Argus isn't focused |
| **Action Cap** | Maximum 50 steps per task—prevents infinite loops or runaway behavior |
| **Single-Step Execution** | One action at a time with screen re-capture between steps; nothing is decided in advance |
| **Visible Travel** | The pointer glides to its target rather than teleporting, so you can see where a click is going before it lands |

**Warning:** Agent Mode controls your real mouse and keyboard. Only direct it at tasks you can afford to have clicked/typed. Always supervise autonomous mode on unfamiliar websites or critical applications.

### Replaying a workflow is blind — deliberately

A live agent looks at the screen before every action. A replay does not: skipping the screenshot and the model call is precisely what makes it free and quick. It clicks the coordinates that worked last time, unless Windows can still name the button that step was for, in which case it finds the button again and follows it if the window has moved.

So it gets the same overlay, the same <kbd>Esc</kbd>, and three limits a live run doesn't need:

- **Stops at the first failure**, instead of typing the remaining steps into whatever is now on screen
- **Refuses a differently shaped screen**, where fixed coordinates would land somewhere else entirely
- **`/workflows <name>` prints every step** before you commit to running any of them

Replay what you'd be happy to watch happen. It is a shortcut for a task you have already seen succeed — not a scheduler, and not something to point at a screen you haven't looked at.

</details>

## everything it can do

The website has [the full guide](https://nikeshsundar.github.io/argus/features.html), with something to try for each one.

<details>
<summary><b>talk mode — ask about your screen</b></summary>
<br>

Ask questions about what's on your screen with full conversation history.
- **Opens like Spotlight.** One bar in the upper middle of the screen, always in the same place, so you can press <kbd>Alt</kbd> + <kbd>`</kbd> and type without looking for it. Drag it by the eye and it stays where you put it. It follows Windows' dark or light setting, and holds still if you have turned *Animation effects* off
- Follow-up context preserved across messages
- See Gemini analyze your screen in real-time
- Chat history is persistent and resumable
- **It draws the answer on your screen.** Ask *"where is…"* or *"which one do I press"* and Argus circles, boxes, underlines or points an arrow at the real control, numbered in the order to follow, with a word or two beside each. The marks sit on the button Windows reports, not on the model's guess, and rub out when you close the bar

</details>

<details>
<summary><b>agent mode — hand it the wheel</b></summary>
<br>

Hand over the wheel and it does the task itself.
- Clicks, types and navigates on your real desktop
- **The pointer travels** — an eased glide with a halo and a click ring, so you can follow every move instead of watching things happen. Tuned for speed, not for show: `/cursor demo` slows it down for recording, `/cursor instant` removes it
- **Acting is the default.** No trigger word needed: *"open instagram"* is understood as an instruction, and so is anything else that isn't recognisably a question. A list under the bar shows what Enter will do, with the other ways to handle the same words one key below
- **Follow-ups work.** *"open gmail and summarise my unread mail"* → *"open it in Edge instead"* continues the same job, rather than
  opening Edge and calling it done. The last few tasks and how each turned out are carried into the next one, for 15 minutes or until `/new`
- **A question gets an answer, not a travelogue.** If the task was to read, check or find something, what comes back is the thing you asked for — not "I opened Gmail"
- **Change your mind halfway.** Press the hotkey while it works and the bar opens in **Change** mode with the task paused. Type or say *"make it Tuesday instead"* and it carries on from where it is. Anything it had already decided but not yet done is dropped, not carried out
- **It clicks the real button.** The model says which control it means; Argus asks Windows where that control actually is and clicks its centre. A slightly wrong guess at the coordinates still lands. Where Windows can't name the control, it uses the model's position as before
- **Take the mouse back whenever you want.** Click, type or scroll and the agent stands down between steps and hands control over; go quiet for three seconds and it picks up where it left off. The frame turns from red to grey, so you always know who is driving
- **It notices when it is going in circles.** Repeating an action that reports success but changes nothing is the one failure a screenshot cannot show it, so repetition is counted and named. Twice gets a blunt correction, three times ends the task honestly instead of burning the remaining steps
- Safety limits: 50 steps max, <kbd>Esc</kbd> stops it mid-movement, and a red frame stays on screen while it has control

**Examples:**
- *"open notepad and write a grocery list"*
- *"open chrome and go to github.com"*
- *"agent find the cheapest flight tomorrow"* — the `agent` prefix still forces it

</details>

<details>
<summary><b>teach mode — it points, you click</b></summary>
<br>

Ask to be *taught* and it refuses to do it for you.

The real control **lights up**, with a card saying what the step does and why — then it waits. You click. It looks at the new screen and lights up the next thing.

> *"teach me how to create a new repo in github"*

- **Points at what is really there.** The model does not guess a spot on a picture: it picks from the list of controls Windows reports, by number. A step naming a button that isn't there is sent back to be checked. If all it has is a guess, the card says *around here*
- **Knows where you type.** It marks the exact line the text cursor is on, and each letter of the command lights up as you type it
- **Knows when you're done, and only then.** Clicking, typing, a shortcut and scrolling are each watched for as what they are. Then it waits for the page to finish changing before looking again
- **Knows when you clicked the wrong thing** — it says so, and where the right one is, without spending a request
- **Ask in the middle.** Stuck? <kbd>Alt</kbd>+<kbd>`</kbd> and say *"I don't see that button"*
- **Checks the web too.** Apps move their buttons, so today's steps are looked up while the first one is on screen
- **Never touches your mouse.** The overlay is click-through; your click reaches the real UI and Argus only watches. It counts key presses without recording which ones, though the next screenshot does show whatever is on your screen
- Tap <kbd>Ctrl</kbd> to move on from any step; <kbd>Esc</kbd> ends the lesson at once, even while it is thinking
- In Talk Mode the same phrase gives numbered written steps instead

No more pausing a YouTube tutorial every four seconds to switch tabs.

Teach Mode never touches your mouse or keyboard. If you are wary of handing over control, start here: the worst it can do is point at the wrong button.

</details>

<details>
<summary><b>voice — say it, and it answers</b></summary>
<br>

Click the mic and say it, then click again. Long instructions are miserable to type and effortless to speak, which is exactly what Agent Mode asks for.

> *(spoken)* "um, open youtube and uh search for mister beast" → **"Open YouTube and search for MrBeast"**

- Fillers, false starts and misheard brand names are cleaned up as part of transcribing — you get what you meant, not a literal transcript
- **Click to record, click to stop.** Never a wake word — nothing listens in the background. The bar turns red and the mic pulses while it's live, <kbd>Esc</kbd> discards a recording, and one stops itself after 60 seconds so a forgotten mic can't stay open
- Talk Mode sends straight away. Agent and Teach put the text in the box and wait for <kbd>Enter</kbd> — speech misheard by one word shouldn't move your mouse
- **Ask out loud and it answers out loud**, sentence by sentence while the answer is still arriving. Type and it stays quiet. `/voice on` always speaks, `/voice off` never does, `/voice fast` and `/voice slow` change the speed. Teach Mode steps are read aloud too
- The voices are the ones built into Windows: free, offline, nothing sent anywhere. Answers come in the language you asked in. To hear Hindi, Tamil or another language, add its voice once under Windows Settings → Time & language → Speech; Argus tells you if one is missing

</details>

<details>
<summary><b>background jobs — hand it off and carry on</b></summary>
<br>

Hand off a piece of research or writing and carry on working.

> `/bg compare the 3 best free video editors for Windows`

- **Never touches your mouse, keyboard or screen**, so it can run while you work. It searches the web, writes the answer and lists its sources
- A Windows notification tells you when it is ready. `/jobs` lists them, `/jobs 2` reads one, `/jobs stop` stops them
- Up to three at once. Each finished one is kept in `/history`, so you can ask follow-up questions
- *"… in the background"* at the end of an ordinary request does the same thing

</details>

<details>
<summary><b>screen memory — ask about something already gone</b></summary>
<br>

Ask about something that is **already gone**.

Argus can keep a short, rolling record of what has been on your screen — in RAM, never on disk — so a question doesn't have to be about what is in front of you right now.

```
/memory on                              keep the last 10 minutes
/recall what was that error code        the dialog you already dismissed
/recall what was the price on that tab  the one you closed
/recall what have i been doing          your standup note, written for you
/memory off                             stop, and forget everything
```

You don't have to type `/recall`. While memory is on, a question that could only be about the past — *"what was that popup"*, *"where did I see that phone number"*, *"what did I close a minute ago"* — is answered from the timeline instead of from the live screen.

- **Every frame is dated.** The answer tells you *when* it saw the thing — "3m ago, in the Chrome window" — so you can go back and check it yourself
- **It quotes, it doesn't paraphrase.** Error codes, prices and file paths come back character for character, and "it isn't in the last 10 minutes" is a valid answer. A plausible-looking invented error code is the one failure you couldn't detect
- **The live screen is always included**, so *"is that error still up"* and *"what changed"* have a now to compare against
- Answering costs one model call. Recording costs none — nothing is sent anywhere until you ask a question

**It is off by default, and it is meant to be obvious when it isn't.** A red **● 10m** pill sits in the bar every time you open it — and it is a button: hover it and it says **Stop**, click it and recording ends and everything held is forgotten, with no confirmation to click through. The tray tooltip says so too, and `/memory purge` empties it without stopping.

</details>

<details>
<summary><b>saved workflows — do it again with no AI call</b></summary>
<br>

Agent Mode costs a model call per step and most of a minute per task, against a free tier of **20 calls a day**. But the second time you ask for the same thing, the answer is already known.

So when a run succeeds, keep it:

```
agent open chrome and go to github.com/new
  → done. Save it with "/save <name>" and it replays instantly next time.

/save new repo
  → Saved "new repo" — 4 steps, about 6s to replay with no model calls.
```

Then just type **`new repo`** in Agent Mode. Same pointer, same overlay, same <kbd>Esc</kbd> — and **zero API calls**, in seconds instead of a minute.

- **Records the agent's actions, not yours.** Watching you would mean a global keyboard hook running all day — a keylogger, in an app whose whole promise is that it isn't watching. The agent's own action list is already structured, already semantic, and already known to have worked
- Only successful actions are kept. A replay has no model to recover with, so a step that failed the first time is never repeated
- A replay **stops at the first failure** rather than typing the rest of the sequence into whatever is now on screen
- **Refuses to run on a differently shaped screen.** Coordinates are normalised, so 1080p → 4K is fine; 16:9 → ultrawide moves every control relative to the grid, and a blind click would land on whatever now occupies that spot
- `/workflows <name>` shows the exact steps before you run anything

</details>

<details>
<summary><b>pick your model — Gemini, Claude or GPT</b></summary>
<br>

`/aimodel` lists what can answer, and you pick.

- **Gemini is the default and it is free** — 20 requests a day, no card, no signup wall. Argus is usable the minute you clone it
- Claude and GPT are one command away: `/aimodel claude sonnet`, `/aimodel 6`. Local Ollama is on the menu but not written yet
- **Paste a key and Argus files it by its own format** — `sk-ant-…`, `sk-…` and `AIza…` each route to the right provider, and Talk Mode switches with them. You never have to say which one it is
- The menu marks which rows are **ready** and which **need a key** before you pick one, rather than letting you find out a request later
- An ambiguous name is refused, not guessed. `/aimodel claude` is fine; `/aimodel flash` matches two models and says so — picking wrong is somebody's money

Agent and Teach Mode still run on Gemini: they are a dozen quick "which control next" calls per task, which is a different job from one answer worth waiting for.

### Two models, on purpose

Talk Mode asks one question and the answer is the product, so it runs a stronger model. Teach Mode shares it: someone reading a step doesn't notice another second, and does notice being pointed at the wrong thing. Agent Mode fires a dozen quick *"which control next"* calls per task, where a slow model is felt a dozen times over.

Measured against the live API on one agent turn:

| Model | Time per turn | Targeting accuracy |
| --- | --- | --- |
| `gemini-3.6-flash` | ~11,000 ms | — |
| `gemini-3.5-flash-lite` *(Agent Mode)* | ~1,500 ms | within 2px |

That is the difference between a three-minute task and a twenty-second one, with no measurable loss in where it clicks.

### Several keys, with failover

`/key` adds rather than replaces. When a key is refused for quota, Argus rests it and the next one picks up the same request — so a limit reached halfway through an agent task doesn't end the task, which is the part that actually hurts.

A newly added key goes to the **front** of the queue — you add one because the last ran out, so trying the spent one first would waste a request every time before reaching it. Cooldowns are also remembered across restarts, since a daily cap outlives the session that discovered it.

A key refused for a *daily* cap is rested for 15 minutes rather than the ~20 seconds the server suggests: that hint is the per-minute window talking, and honouring it would spend the key again immediately. A key rejected outright (`401`) is set aside for the session — no amount of waiting fixes a wrong credential — and `/keys` shows it as *rejected* so you know which to replace.

`/keys` shows the pool and what's ready.

> [!NOTE]
> Extra keys only add headroom if they come from **different Google Cloud projects**. Quota is per project, so a second key in the same project shares the same exhausted allowance — verified the hard way. If you want real headroom, enabling billing removes the daily cap entirely, and `gemini-3.5-flash-lite` costs cents.

Argus also tries to spend fewer requests per task. Putting text in a box — an address bar, a search field, a form — used to be three round trips (click, type, press Enter) and is now one, since on a 20-a-day budget the number of steps matters more than the speed of each.

> [!IMPORTANT]
> **Free-tier quota is per model, per project, per day** — and it is small. `gemini-3.6-flash` allows **20 requests/day**, which one agent task can exhaust on its own. Since the limit is per *model*, setting Agent Mode to a different one gives it its own allowance, and Teach Mode moves on to it when its own runs out. A second API key in the same Google Cloud project shares the same quota, so making a new key does not reset it.

</details>

<details>
<summary><b>chat history</b></summary>
<br>

Every conversation is saved automatically, so you can resume later without losing context.

- Pick up conversations with `/history` or the "Past chats" option
- Chat text is preserved; screenshots are not (only held in RAM)
- Switching to a new screen mid-conversation? No problem—the AI sees your current screen while remembering what you discussed
- All chats stored locally in `%APPDATA%\argus\history.json`
- Use `/forget` to delete all history at once

This design lets you build on conversations across sessions while maintaining privacy.

</details>

<details>
<summary><b>the hotkey</b></summary>
<br>

By default, Argus binds <kbd>Alt</kbd>+<kbd>`</kbd>. 

Why not <kbd>Win</kbd>+<kbd>key</kbd>? Windows restricts Win-combinations at the OS level and doesn't hand them to apps. Argus uses a low-level keyboard hook (same as PowerToys) to capture keys when Electron can't claim them natively.

A hook can *see* a keystroke but cannot *block* it from reaching other apps. That's why <kbd>Win</kbd>+<kbd>`</kbd> isn't the default: it would open Windows Terminal's quake mode every time. <kbd>Alt</kbd>+<kbd>`</kbd> is free on stock Windows.

**Conflicting hotkey?** Rebind with `/hotkey Control+Alt+Space` or any combo you prefer.

</details>

## commands

Type <kbd>/</kbd> in the bar to see them all. These are the ones you will use most:

| Command | What it does |
| --- | --- |
| `/tutorial` | A guided tour. Works with no key |
| `/key <api-key>` | Add a key. Add several and Argus switches when one runs out |
| `/voice on` · `off` · `auto` | When it answers out loud |
| `/bg <task>` · `/jobs` | Work in the background, and see the results |
| `/safety strict` | Ask before every step |
| `/history` · `/new` | Go back to an old chat, or start a fresh one |

<details>
<summary><b>Every command and shortcut</b></summary>
<br>

### Opening the Bar
| Shortcut | Action |
| --- | --- |
| <kbd>Alt</kbd>+<kbd>`</kbd> | Open / close the bar (default, rebindable) |

### In the Bar
The bar is just an input. Nothing floats over your screen until you ask it to.

| Key | Action |
| --- | --- |
| <kbd>/</kbd> | Open the command palette |
| <kbd>↑</kbd> / <kbd>↓</kbd> | Navigate the palette |
| <kbd>Enter</kbd> | Send, or run the highlighted command |
| <kbd>Esc</kbd> | Close the bar |
| *pick a row* | **Do it for me**, **Just tell me**, **Show me how** or **Do it in the background**, with <kbd>↑</kbd> <kbd>↓</kbd> and <kbd>Enter</kbd> |
| *click the chip* | Switch between **Talk** and **Agent** |

The top row of the list is what pressing <kbd>Enter</kbd> will do, and it updates as you type. The chip on the right names the mode; it turns blue and reads **Teach** the moment it sees *"teach me…"*.

### While Agent or Teach Mode is running
| Key | Action |
| --- | --- |
| <kbd>Alt</kbd>+<kbd>`</kbd> | *(Agent Mode)* pause and say what to change. *(Teach Mode)* ask about the step you are on. Close the bar without typing and it carries on |
| <kbd>Esc</kbd> | Stop immediately — interrupts a pointer glide mid-movement |
| Tap <kbd>Ctrl</kbd> | *(Teach Mode)* mark the step done and move on |

### Commands
Type these into the bar to configure or control Argus:

| Command | Description |
| --- | --- |
| `/tutorial` | The guided tour of every mode, read inside the bar. **Needs no API key** |
| `/tutorial <n>` | Jump to a page. Also `next`, `back`, `exit` |
| `/key <api-key>` | Add a Gemini API key (keys stack; they don't replace each other) |
| `/keys` | List the keys in rotation, and whether each is ready or resting |
| `/keys <k1> <k2> …` | Load several keys at once, in the order given |
| `/keys reset` | Clear cooldowns and try every key again |
| `/keys clear` | Remove every stored key |
| `/aimodel` | The model menu: Gemini (free), Claude or GPT. Says which ones your keys cover |
| `/aimodel <n>` | Pick by row number, or by name — `/aimodel claude sonnet` |
| `/model <model-id>` | Set a raw model id for Talk and Teach, for anything the menu doesn't list |
| `/model agent <id>` | Change the Agent Mode model (a fast one; see below) |
| `/hotkey <combo>` | Rebind the activation hotkey (e.g., `Control+Alt+Space`) |
| `/cursor <pace>` | Pointer speed: `natural` (default), `demo` (slow, for recording), `instant` |
| `/save <name>` | Keep the last successful Agent run as a replayable workflow |
| `/workflows` | List saved workflows, with step counts and how often each is used |
| `/workflows <name>` | Show a workflow's exact steps before running it |
| `/workflows delete <name>` | Remove one |
| `/workflows clear` | Remove them all |
| `/run <name>` | Replay a workflow — no model call. Typing the bare name in Agent Mode does the same |
| `/bg <task>` | Research or write something in the background while you work |
| `/jobs` | Background jobs, running and finished. `/jobs <n>` reads one, `/jobs stop [n]` stops, `/jobs clear` tidies up |
| `/voice` | When Argus answers out loud: `auto` (default), `on`, `off`. Also `slow`, `normal`, `fast`, `test` |
| `/memory on [minutes]` | Start remembering the screen (default 10 min, max 60) |
| `/memory` | Whether it's recording, how much is held, how far back |
| `/recall <question>` | Ask about something already gone |
| `/memory purge` | Forget everything held right now |
| `/memory off` | Stop recording, and forget everything |
| `/safety <level>` | `strict` asks before every step, `off` never asks. The default asks before the risky ones |
| `/limits` | Fence the agent in: `/limits apps chrome`, `/limits sites gmail.com`, `/limits never delete, pay`, `/limits steps <n>` |
| `/history` | Browse and resume past conversations |
| `/new` | Start a fresh chat |
| `/forget` | Delete all saved chats permanently |
| `/help` | List all commands |

Brand new? `/tutorial` is the one command that works before a key is set — eleven short pages covering every mode, without a single model call.

</details>

## what is next

- [ ] Ollama vision provider (it is on the menu; the implementation is not written yet)
- [ ] Local transcription (Whisper) — voice off the daily quota entirely
- [ ] Plan preview & undo for Agent Mode
- [ ] Replayable lessons — save a Teach Mode walkthrough and share it
- [ ] Settings UI (currently all in-bar commands)
- [ ] Prebuilt installers in GitHub Releases
- [ ] Multi-monitor support optimization

<details>
<summary><b>Already done</b></summary>
<br>

- [x] Global hotkey (including Win combinations), system tray, request bar
- [x] In-memory screen capture with zero-disk storage
- [x] Talk Mode with follow-up context (Gemini)
- [x] Command palette in the bar
- [x] Persistent chat history (resumable conversations)
- [x] Agent Mode with autonomous mouse & keyboard (Gemini)
- [x] Visible pointer travel — eased glide, halo, click ring, three speeds
- [x] Intent routing — instructions reach the agent without a trigger word; questions still stay in Talk
- [x] Teach Mode — ghost cursor, captioned steps, waits for the learner
- [x] Voice input — click to record, filler-cleaned transcription
- [x] Saved workflows — replay a successful Agent run with no model call
- [x] Screen memory — ask about something that is already gone, RAM-only, opt-in
- [x] Agent follow-ups — a new task is read alongside the last few and how they went
- [x] Model picker — Gemini free by default, Claude and OpenAI one command away
- [x] The agent yields — touch the mouse and it stands aside, resumes when you stop
- [x] Agent Mode roughly twice as fast — JPEG captures, a fixed double-request bug, tighter pacing
- [x] On-screen annotations — circles, boxes, arrows and underlines on the real controls
- [x] Spoken answers, using the voices built into Windows
- [x] Change a running task by typing or talking to it
- [x] Exact clicking through Windows UI Automation, with a safety check on the button's real name
- [x] Background agents for research and writing
- [x] Address bar autocomplete no longer hijacks navigation, and loops are caught instead of run to the step limit
- [x] Encrypt stored API keys with Electron `safeStorage`

</details>

## build on it

Argus is MIT licensed. Fork it, rename it, ship it inside your own app. Help is welcome too:

- **Ollama:** it is on the model menu but not written yet. A provider in `src/main/providers/` would let you ask about your screen with nothing leaving your PC
- **Agent Mode on other models:** Talk Mode runs on Gemini, Claude or GPT, but Agent and Teach only run on Gemini
- **Settings UI:** Build a dedicated settings window instead of bar-only commands
- **Agent improvements:** Better task decomposition, improved reliability, multi-window support
- **Tests:** Expand test coverage for agent logic and edge cases
- **Documentation:** Improve getting started guides, API docs, architecture docs

<details>
<summary><b>Set up, project layout and tests</b></summary>
<br>

### Setup
```bash
npm run dev        # run with hot reload
npm run typecheck  # type-check main, preload, and renderer
npm test           # run unit tests
npm run build      # bundle to out/
npm run icon       # regenerate resources/icon.png
```

### Project Structure
```
src/main/       Electron main process — hotkey, screen capture, agent loop,
                teach loop, pointer glide, windows, system tray
src/preload/    Context-isolated bridge exposed to the renderer
src/renderer/   UI: request bar, agent overlay, ghost cursor
src/shared/     Shared logic used across processes — intent routing, teach
                parsing, pointer easing (all unit tested)
tests/          Unit tests for core logic and integration
```

### Key Technologies
- **Electron** — Cross-platform desktop framework
- **Vite** — Lightning-fast build tooling  
- **TypeScript** — Type-safe codebase
- **Google Gemini** — vision and tool-calling behind all three modes
- **Windows UI Automation** — where each button really is
- **nut.js / uiohook** — pointer control, and watching the learner's clicks without intercepting them

### Sending a change
1. Fork the repo and clone locally
2. Run `npm install && npm run dev`
3. Make your changes
4. Run `npm test` to verify tests pass
5. Submit a PR with a clear description of your changes

All PRs should maintain TypeScript strict mode and pass the existing test suite.

</details>

<details>
<summary><b>Record a new demo</b></summary>
<br>

```powershell
winget install Gyan.FFmpeg          # once, if you don't have it
.\scripts\record-demo.ps1 -Seconds 10
```

Five seconds of countdown, then it writes `docs/demo.gif` and `docs/demo.mp4` (H.264 / yuv420p, the combination GitHub's own docs ask for). `-Region 240,140,1440,810` crops to where the action is, which beats shrinking the whole desktop until the text is mush.

Already have a recording? Cut the GIF straight out of it — the source file is never modified:

```powershell
ffmpeg -ss 41 -t 11 -i your-recording.mp4 `
  -vf "fps=10,scale=760:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=3" `
  -loop 0 docs/demo.gif
```

Two rules worth knowing. A GIF holds 256 colours, so a decorative gradient border costs you palette entries that should be spent on UI text — crop it off. And keep the GIF under ~5 MB: it autoplays, so every visitor downloads all of it before they have decided whether they care.

**Shoot Teach Mode next.** It explains itself with no narration: <kbd>Alt</kbd>+<kbd>`</kbd>, *"teach me how to change my display resolution"*, then click each thing that lights up. Whatever is on your screen ends up in a public file, so close anything you would not post.

</details>

---

<div align="center">

**use your computer just by asking.**

Made by [nikeshsundar](https://github.com/nikeshsundar) &nbsp;·&nbsp; [MIT](LICENSE) &nbsp;·&nbsp; if Argus helps you, [a star](https://github.com/nikeshsundar/argus) helps it back

</div>
