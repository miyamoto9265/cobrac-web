# CoBRAC Agents user manual

A guide for people who make BRA (Brain Reference Architecture) data with CoBRAC Agents. If you are new, read "What it does" and "Getting started" and you can run your first project. Open the other sections from the table of contents when you need them. The "?" buttons on the screens have short explanations as well.

## What it does

Enter an ROI (region of interest) and a TLF (top-level function) and run: an AI agent surveys the literature and builds the BRA data. The work runs on the server, so it goes on when you close the browser.

![From ROI and TLF to BRA data](./figures/manual-overview.en.svg "From ROI and TLF to BRA data. Each output appears on the screen when its step is done")

- **HCD** (circuit diagram): the circuits (UCs) of the region and the connections between them, with the papers that support them.
- **FRG** (function breakdown): a tree that breaks the TLF down through groups (GNs) to UCs.
- **CSV and BRA xlsx**: the data for submission, built from the HCD and the FRG. The xlsx comes in two formats: CoBRAC's own and the official Template-v2-3.
- When the agent needs a decision it asks you a question, and continues once you answer. After completion you can change the result with follow-up instructions.
- One run takes from tens of minutes to a few hours and costs OpenAI usage ([costs](#where-do-i-see-the-cost)).
- To work with others on a shared budget, create a [team](#teams).
- To build many projects, start a mission with the [CoBRAC Orchestrator](#cobrac-orchestrator); it plans them and builds them in turn for you.

## Getting started

![Four steps to get started](./figures/manual-start.en.svg "From creating an account to the first project")

### Create an account

1. On the sign-in screen, choose "Create an account" and enter your e-mail address and a password (10 characters or more).
2. Enter the confirmation code from the e-mail, and you can sign in. If no code arrives, press "Resend code".
3. If you forget your password, use "Forgot password" on the sign-in screen.

If sign-up is closed, ask an admin.

### Get approved

To run agents, have an admin approve you. Once approved, "API keys" in Settings shows "No key needed" and you can start right away.

To run on your own account instead, press "Register" on the provider's row (OpenAI, Anthropic or DeepSeek) under "API keys" in Settings, paste the key and press "Save". It is stored encrypted, later jobs on that provider's models run with your key, and usage is billed to your account. Delete it to go back. Without approval, registering your own key also lets you run jobs.

## Create a project

Press "+ Project" at the top of the sidebar.

1. Write a brain region in **ROI** and the function it serves in **TLF**. Either one alone is enough. Press "Choose automatically" at the right of the field you leave blank, and the agent chooses one that fits the other. Typing a region name in the ROI shows suggestions. "Use example" fills in an example.
2. If needed, use the buttons under the input:
   - "+": attach reference materials (files and URLs).
   - "Canon": choose one when circuit definitions should match other projects ([using a Canon](#using-a-canon)).
   - "Hypothesis mode": check it to include connections and UCs that the literature does not directly support, marked as hypotheses ([hypothesis mode](#hypothesis-mode)).
   - "v": model, reasoning effort and research mode ([research mode and models](#research-mode-and-models)).
3. Press "Run" (or Enter in the TLF; Shift+Enter adds a line).

The project gets a name automatically; you can change it on the project page.

### Research mode and models

- **Research mode** (on by default): before the HCD, the agent surveys PubMed and Europe PMC in depth. When off, the run is faster and cheaper but the survey is shallower. It cannot be changed after creation.
- **Model and reasoning effort**: the model and reasoning effort you pick on the create screen, and the agent model you pick in a mission, are remembered and become the starting values of your next project or mission. Choosing "Default" goes back to the app's default. The remembered values also show under "Default model / reasoning effort" in Settings, where you can change them. High reasoning effort is recommended.

## The project page and the agent

After "Run" you are on the project page. You can also open it from "History" in the sidebar, or from "See all" (the project list) next to that heading. Projects made by the Orchestrator are grouped into one row per mission in the history.

Hover a history row and press its icon to **archive** a project or a mission (on a phone the icon is always shown). Archiving only hides the row from the history: nothing stops, and Canons and publishing are not affected. Archived items no longer appear in the history. They stay in the project list ("See all") and in the mission list, dimmed, marked "Archived" and listed after the others. To restore one, use the project list ("See all") for a project, or the mission's own page for a mission.

![The project page](./figures/manual-workspace.en.svg "Header and progress, the outputs in tabs, and the Agent panel (on the right on a computer, behind a button on a phone)")

- **Header**: name, status, ROI and TLF, model, usage, downloads and more.
- **Progress**: how far the run is: research → HCD ⇄ FRG → CSV → xlsx.
- **Tabs**: HCD, FRG, Tables, Report, Decision log, Article and Versions.
- **Agent panel**: the log of the run, questions and the input box.

### Status

| Status | Meaning |
| ------ | ------- |
| Queued | Waiting for its turn to start |
| Running, Finalizing | The agent is working |
| Waiting for answer | The agent asked a question; answering resumes the run |
| Completed | The BRA data is ready; follow-up instructions can change it |
| Failed, Cancelled | The run stopped; "Retry from here" resumes it |

### Answer a question

A question appears at the end of the Agent panel in an amber box. Press one of its options or write your answer in the input box and send it, and the run resumes.

### Follow-up instructions

On a completed project, write what to change in the input box of the Agent panel (for example "Add a UC for … and review the connections"). The instruction runs as a new job and costs usage.

### Stop and retry

- While running, "Stop" in the header stops the run.
- A failed or cancelled project resumes from its last outputs with "Retry from here". One job stops after 6 hours; continue with a retry then as well.
- Delete a project you no longer need with the bin button in the header.

## Reading the outputs

Each output appears in its tab when its step is done.

- **HCD graph**: nodes are circuits (UCs); arrows are connections. Select one to see its details, including the supporting papers and quotes. Dashed boxes are Collections (UCs that come from splitting one circuit). You can rearrange and restyle the graph and save it as PNG.
- **FRG graph**: a tree from the TLF through GNs to UCs. Selecting a UC or a GN can take you to, or highlight, the matching circuits in the HCD.
- **Tables**: the five CSV files as tables; the raw files can be downloaded.
- **Report and decision log**: the agent's report of the work, and what it decided and why.
- **BRA xlsx**: when the data is complete, the header has the download button "BRA data (xlsx)" (the official Template-v2-3 format).
- **BRAES set**: downloads, as a zip, the files the BRAES submission form asks for (BRA data, BIF / HCD / FRG images, a data paper draft, and a note of the values to enter in the form). The BRA data comes as CSVs for the BRA Data Converter: put the CSV folder on Google Drive, convert it with the converter, and attach the spreadsheet it makes to the form. You are asked for the BRAES Project ID (e.g. YT20Oculomotor); check the proposal and press "Download". The images can be opened and adjusted in draw.io. The data paper is LaTeX in the format of WBAI's template, with the method, the figures of the data and the references already written in. Fill in the red [ ] marks (affiliation, e-mail, the Review Tool result and so on) and compile it into a PDF, for example on Overleaf.
- **Accepted in BRAES**: a project whose BRA data BRAES has accepted has a green "Accepted in BRAES" mark next to its name. For now, a site admin checks the acceptance and sets the mark on each project by hand. Point at the mark to see when it was set and for which version. The mark shows on the project page, in the project list and in the public library. Clones and copies do not carry it.

### Versions

Each time a run or a follow-up finishes, its result is kept as a version (v1, v2, …). In the "Versions" tab you can open the tables of a version or compare two versions to see which rows changed.

When the site has a BRA-DB, the "BRA-DB" box of a version registers that version in BRA-DB.

## Hypothesis mode

By default, the BRA contains only connections and UCs that the literature directly supports. With "Hypothesis mode" checked, connections and UC properties that the literature does not directly support can be included, marked as **hypotheses**. A hypothesis still needs at least one premise paper.

- **When creating**: checking "Hypothesis mode" on the create screen opens its settings: which kinds of claims may be hypotheses, and the share limit (20% by default). Above the limit, the work goes back to the agent.
- **With a follow-up**: turn on "Allow hypotheses with this instruction" under the input box and send. Select circuits or GNs in a graph first to limit the scope to them. Writing "hypotheses are fine" in the instruction alone does not allow them.
- **How they look**: in the graphs, hypothetical connections and UCs are dotted and marked "H". "Hide hypotheses" shows only the literature-supported graph.
- Hypotheses are not added to a Canon's shared definitions, and versions with hypotheses cannot be registered in BRA-DB for now.
- The tool does not suggest studies or experiments to test hypotheses. To reduce them, send a follow-up such as "Find evidence for H3 and replace it".

## Explanatory articles

When the BRA data is complete, the "Article" tab makes an illustrated article about it in a language you choose. Choose the "Article language" and a model, then press "Create article". It takes a few minutes and its usage is added to the project. Articles can be downloaded as .md. If the BRA data changes afterwards, "Recreate article" brings it up to date.

## Canons

A **Canon** is a set of projects that keep circuit definitions consistent. Within a Canon the same circuit has the same ID, name and breakdown in every project.

### Using a Canon

- On the "Canon" page from the sidebar, press "New Canon" and create one with a name and a granularity policy (for example "neocortex by area × projection class, subcortex by whole nucleus"). Add existing projects with "Add a project" under "Manage" next to the member projects in the "Activity" panel of the Canon page.
- For a new project, choose a Canon with the "Canon" button on the create screen. Settings has a default Canon for new projects.
- A project can be in one Canon only.

### The Canon page

The "Canon" button in the sidebar opens the list of Canons. Each Canon's card shows its latest rev, its number of projects and the missions delivering to it (how many are running, if any). A Canon a mission creates when it starts has a dashed card that opens that mission. Choose a Canon to open its page, which is centred on the graph like a project page: a header, tabs below it, and the "Activity" panel on the right.

- **Header**: press the Canon's name to switch to another Canon. "All Canons" at the bottom of the menu goes back to the list. The (?) next to the name shows the ID, granularity policy, description and counts. The gear icon opens the settings.
- **HCD graph**: the circuits and connections of the latest approved rev, drawn like a project's HCD. Select a circuit to see which projects pushed it. The menu at the top right highlights one project's circuits, or the circuits with problems. The arrangement of the graph is saved in this browser.
- **Tables**: circuits, connections and references as tables, with CSV download.
- **Problems**: the problems raised on the Canon, and a form to raise one.
- **History**: the approved revs with their PRs and who approved them.

The "Activity" panel shows the missions building this Canon with their progress, the PRs to review, open problems and the member projects. PRs without conflicts can be approved together with "Approve selected". Choose a project to highlight its circuits on the graph; several projects can be highlighted at once. The eye icon hides on the graph the circuits and connections that only that project brought (those another project also pushed stay). "Show all" brings everything back. "Manage" opens adding and removing member projects, the list of PRs, and sending a PR to another Canon. While a mission runs, the panel updates by itself. On narrow screens, open it with the "Activity" button at the end of the tabs.

The settings hold the name, granularity policy and description, the co-editors, and the public page and whether PRs are accepted.

While a Canon is still empty (rev 0), the graph area offers "New mission" and "Add projects".

### How a Canon guides generation

Projects in a Canon are built to its definitions (circuit IDs, names, breakdowns, connections and references). Circuits the Canon does not have yet follow its granularity policy.

### Push and review

![Canon basics](./figures/manual-canon.en.svg "A push creates a pull request; when the owner or a co-editor approves it, the Canon gets a new rev")

1. **Push**: on a completed project, "Push to Canon" shows the differences and creates a pull request (PR). The Canon does not change until the PR is approved.
2. **Review**: the Canon's owner or a co-editor checks the changes, the check results and the AI review (which points out issues but does not decide) on the PR page.
3. **Decide**: "Approve" creates a new rev (version) of the Canon. "Request changes" and "Reject" are also available. PRs without conflicts can be approved together with "Approve selected" in the "Activity" panel of the Canon page.

The owner can add **co-editors** by the e-mail address they signed up with. Co-editors open the Canon from "Shared with you" and can review its PRs.

### Keeping up with revs

The project header shows the rev the project follows (for example "rev 1 (latest 2)"). "Update to latest" makes the next run follow the new definitions. When definitions this project uses have changed, "Align with Canon" also sends a follow-up instruction to update the project.

### Reporting a problem

When you find an error in a circuit, connection or reference of a Canon, report it on the "Problems" tab of the Canon page, or with "Report a problem" on a graph node, with its kind and reason. The entry and what it reaches (the Sub-Circuits of a Collection, the connections on them) are flagged together, and the projects that use them are listed. The agent does not copy an entry that has a problem.

Fix the values in a PR: tick the problem under "Problems this pull request fixes" and approve, and it becomes "Fixed". If it was not an error, choose "Not a problem"; if the entry itself is wrong, choose "Withdraw". The owner then presses "Align all projects" to send the follow-up to every finished project it affects.

## CoBRAC Orchestrator

**CoBRAC Orchestrator** takes a goal, plans the BRA projects (ROI × TLF) to build and builds them. One piece of work you hand it, with a goal and a cost limit, is a **mission**; what it writes inside the mission (rows, waves and policy) is the **plan**. Once you have checked the plan and pressed "Start", the rows run automatically in **waves**, within the concurrency limits. Making the plan starts nothing: no project is created before you press "Start".

### Create a mission

1. Press "+ Mission" at the top of the sidebar and enter a name and a goal (for example "Cover the BRA of language").
2. With the “+” under the fields, add files (CSV, xlsx, PDF and others) or choose “Paste a list” and paste one. Each entry of the list is one project.
3. Choose the Canon the projects are delivered to with the "Canon" chip. "New Canon" is chosen at first: name it in the "Canon" field of the card (its own name, not the mission's). Press the chip to switch to one of your Canons or to "None". Opened from "New mission" on a Canon's page, the screen starts with that Canon chosen.
4. "Create plan" has the AI write a draft of the rows from the goal and the sources (it takes a few minutes and its cost is recorded). The mission does not start yet. The button cannot be pressed without a goal or materials.
5. Before drafting, when the goal leaves the scope or priorities open, the Orchestrator may ask 0–3 questions (and, after your answers, one more round of follow-up questions). Pick an answer or write your own and press "Answer". It decides questions you leave blank, or all of them with "Leave it to the Orchestrator". Even in an autonomous run, you answer these questions yourself.
6. The draft screen has four parts. "1. What to build" edits the goal, adds and removes files and writes the draft. "2. Rows and waves" adds, removes and reorders rows. "3. How it runs" chooses the autonomous run, the Canon, the models and the research mode. "4. Start" shows the estimate and how the mission will run, and starts it.
7. The "Orchestrator" panel on the right of the page lets you talk with the Orchestrator (see "Talk with the Orchestrator" below).

### Ordering

- Each row has **anchors** for the regions it involves. Rows that would build the same circuits (sharing anchors) are not put in the same wave.
- Rows shared with many others are **baseline projects**, built first, one at a time. The later rows take their circuits as their baseline.
- "Order automatically" works out the waves again from the anchors and dependencies. If you change rows or waves by hand and save, your order is used as it is.
- A row whose ROI × TLF already has a completed project is marked "Existing" and is done without building. Tick "Rebuild" to build it anyway.

### Start and run

- "Start" shows the estimate (time and cost) before starting. A draft never starts on its own, even in an autonomous run.
- A failed row is retried automatically up to 2 times; after that it "Needs attention" (choose "Retry" or "Skip").
- An automatically ordered mission does not wait for a wave to end. A row starts in the next free slot as soon as the rows it depends on are done and no row building the same circuits is in progress. The **lanes** map on the mission page shows at a glance which rows are done, running, next or waiting (click a tile to go to its row), and a waiting row says what it waits for.
- In an automatically ordered mission, rows may be proposed for adding or removing as rows finish. A proposal changes nothing until you approve it.
- The top of a mission's page and of a project's page shows the Canon it delivers to and the mission it belongs to, as "Canon … › Mission … › Project". Each one is a link. A Canon is shown in violet, a mission in blue and a project in teal. In the sidebar history, a mission's entry names its Canon too.
- "Missions" in the sidebar opens the list of missions: running ones, drafts, then finished ones, each with the name of the Canon it delivers to. "Group by Canon" groups them by Canon instead (the choice is kept in your browser).
- "Your turn" at the top of the mission list gathers what is waiting for you, such as questions and approvals. Its count shows beside "Missions" in the sidebar on every screen.
- The mission page has the tabs "Overview", "Projects", "In the Canon", "History" and "Settings". "In the Canon" shows the Canon's graph with what this mission's projects added highlighted.
- What waits for you on a mission (questions, decisions, projects that need attention, proposals) is gathered under "Needs you" at the top of the "Orchestrator" panel on the right of the mission page. On a narrow screen, open it with the "Orchestrator" button at the right end of the tabs.
- The projects a mission creates open on the usual project page.

### Talk with the Orchestrator

Write to the Orchestrator in the "Orchestrator" panel on the right of the mission page, as you would to a colleague (Enter sends, Shift+Enter breaks the line). A reply comes in a minute or two, and its cost counts toward the mission.

- **While planning**: besides answering questions, it adds, removes or edits rows, changes priorities or the policy, or writes the draft again when you ask (e.g. "Put the hippocampal rows first"). What it did is listed under its reply, and "Undo" puts the draft back.
- **While running**: ask how it is going, or ask it to add or remove rows that have not started, retry or skip rows, or pause and resume.
- **After it ends**: ask about the results.
- The questions asked before the draft can be answered in the panel too.
- Starting and stopping the mission stay your buttons: the Orchestrator never starts or stops it.

### Missions with a Canon

With a Canon set on the mission, each completed row is pushed to the Canon automatically and is "Awaiting approval"; it is complete once a person approves its PR. The AI review runs automatically too. Rows that cannot go on by themselves, such as ones with unresolved conflicts, need "Your decision", with the reason shown.

### Autonomous run

In an **autonomous run** the Orchestrator acts for you and takes the mission to the end. It is the default for a new mission: check the **cost limit** (USD) under "3. How it runs" of the draft and press "Start"; from there the Orchestrator takes over.

To handle pull requests, conflicts and questions yourself, turn on "Handle pull requests and conflicts yourself" under "3. How it runs" of the draft before you start. In such a mission you answer the questions, review the PRs and decide on the rows that need attention or a decision.

- The mission runs once you press "Start". A new Canon, when chosen, is created at this point.
- The rows' agents may ask questions. The Orchestrator's AI answers each one after reading the row, the mission's goal and policy, the Canon's policy and the decision log, with no limit on the number of answers (the row shows "AI answers: n").
- The AI reads each PR and approves, requests changes or rejects it.
- When a row needs attention or a decision, the Orchestrator's AI picks one of the choices you would have and records why. Only when the mission's Canon is gone does the mission pause for you.
- Re-plan proposals (rows to add or remove) are applied as soon as they arrive.
- A failed Orchestrator job is asked again after a short wait (at most an hour).
- When the cost reaches the limit, nothing new starts and the mission pauses. Raise the limit to resume.

### Questions, pause and cancel

- When an agent asks a question, only its row stops, and the question appears under "Questions" in "Needs you" in the Orchestrator panel of the mission page. Answering resumes that row.
- Each mission can be paused on its own, from the mission screen or with the button at the top right of its lane in the mission list. A paused mission starts no new rows and no work of the Orchestrator's AI; running rows go on. "Resume" continues from where it stopped.
- "Cancel" also stops the running jobs. A cancelled mission can be resumed.
- A finished mission can be deleted on the "Settings" tab of its page. Deleting a mission keeps the projects it created. The mission's row leaves the sidebar history, and its projects stay in the "See all" list. Deleting a Canon also deletes its finished (completed or cancelled) missions.

## Publishing and cloning

- Projects and Canons can be made public with the button in their header, and made private again at any time.
- Anyone signed in can see public items in the "Public library". The agent's log, costs and e-mail addresses are not shown.
- "Clone" copies a public project into a new private project of yours. The original does not change.
- Other users can send PRs to a public Canon. Only the owner approves.

## Teams

A **team** lets several people work on the same API keys (the team's budget). A team has its own **workspace**, and everyone in the team can see the projects, missions and Canons made in it. Your personal workspace stays as it is, and you can belong to several teams.

### Create a team and switch workspaces

- Open the workspace switcher at the top of the sidebar, press "Create a team" and enter a name. The person who creates the team becomes its admin.
- The same switcher moves between your personal workspace and a team's workspace. Under the team's name, "On the team's budget" or "On your own key" tells you which key runs the jobs in that workspace.
- The icon next to the team's name opens the team page.

### Invite members

- On the team page, press "Make a link" on the "Invite" tab to make an invite link. You can set an expiry and a limit on the number of people. Share the link as a URL, a QR code or an e-mail; e-mails can go to addresses without an account too.
- Anyone who opens the link and signs in (or signs up) joins as a member.
- "Make a new link" or "Disable the link" stops the old link.
- On "Members", an admin can change a member's role (admin or member) or remove a member. A team always keeps at least one admin. A member can leave with "Leave the team"; what they made stays.

### The team's budget

- An admin registers the team's API keys on the team page's "Settings" tab. Members cannot see the keys themselves. A model whose provider has no team key runs on each person's own key.
- On "Budget", an admin sets the budget period (start and end), monthly limits (for the whole team and for each member) and which models the team's keys run. Months are calendar months (UTC), counted with estimated costs. When a limit is reached, no new job starts on the team's keys that month.
- The team's keys are used only during the budget period. Outside it, jobs run on each person's own key.
- When the budget ends or an admin presses "Stop the budget", jobs on the team's keys stop and the team's missions pause. Each project keeps its work, and its creator continues it on their own key with "Retry from where it left off". From three days before the end, and after it, a banner at the top of the team's workspace says so. "Use the budget again" restarts it.
- The team page shows what is left of your month. Admins also see the cost per member and per project.

### What you can see and do in a team

- Other members' projects and missions open view only ("…'s project (view only)" at the top). Only the creator and the team's admins can run or change them. When an admin runs another member's project or mission, it runs on the team's budget only.
- Members can send their own projects to the team's Canons and comment on PRs.
- "Copy" on a project makes a copy of its finished data in your personal workspace or in another team you belong to. The original stays as it is.
- An admin can delete the team. Its jobs on the team's keys stop, its missions pause, and every project, mission and Canon goes back to its creator's personal workspace. This cannot be undone.

## Settings

Settings, the gear icon next to your email address at the bottom of the sidebar, has:

- **API keys**: the state of each provider (OpenAI, Anthropic, DeepSeek), and registering, changing or deleting your own key
- **Profile**: display name and Contributor name (written to Project.csv and the xlsx; English is recommended). Affiliation and contact e-mail are optional; when filled in, they go into the data paper and the form note of the BRAES set. Write the affiliation in English as department, institution, city, country. An empty contact e-mail means your sign-in e-mail
- **Default model / reasoning effort / Canon**: starting values for new projects
- **Change password**
- **Language**

To sign out, press the icon to the right of the gear. The display language and the theme (light or dark) can also be switched at the bottom of the sidebar. Press the version number at the very bottom of the sidebar for the release notes, which list what changed in the app.

## Troubleshooting

### I cannot run a project

If the screen says that no OpenAI API key is available, ask an admin to approve you or register your own key in Settings ([get approved](#get-approved)). If it says that jobs cannot run right now, ask an admin.

### The model I want is not in the list

The lists show only the models you can use. To use others, ask an admin or register your own key.

### The run seems stuck

The last row of the Agent panel shows the current step and the elapsed time. If the status is "Waiting for answer", answer the question; if it is "Failed" or "Cancelled", press "Retry from here".

### Where do I see the cost?

Press the usage in the header for the tokens and estimated cost of each job. "Projects" shows the total of all projects. Costs are estimates; check the OpenAI dashboard for what you are actually billed.

### I want to change the result

On a completed project, send a follow-up instruction from the Agent panel. To start over, create a new project.

## Data sources

CoBRAC names brain regions with the Allen Institute's HOMBA (Harmonized Ontology of Mammalian Brain Anatomy). UC anchors (such as `HOMBA:12261`), DHBA names and acronyms, and the region hierarchy come from HOMBA. HOMBA is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). CoBRAC reads HOMBA through ROSETTA Candidate Search (RCS). RCS corrects some typos and adds its own subdivisions and search aliases. These changes are not made by the Allen Institute.

When you use the outputs in a paper or a talk, or share them with others, credit HOMBA.

- Source: [HOMBA ontology (CCF-MAP)](https://alleninstitute.github.io/CCF-MAP/docs/HOMBA_ontology_v1.html), [Allen Brain Knowledge Platform](https://knowledge.brain-map.org/data/4OGSMDGXKB34DVKGTJW) (RRID:SCR_027628)
- Paper: Ding, S.-L., Bhandiwad, A. A., Rosen, B. Q., Seeman, S. C., et al. (2026). Harmonized brain ontology and 3D atlases for human, macaque, and marmoset basal ganglia. *Cell*, 189(23). https://doi.org/10.1016/j.cell.2026.10.033

You can open this section at any time from "Credits" at the bottom of the sidebar.
