# Exam Prep Template — User Guide

**A zero-dependency, configuration-driven study system for any subject**

![No Build Step](https://img.shields.io/badge/No%20Build%20Step-orange)
![Python 3 · stdlib only](https://img.shields.io/badge/Python%203-stdlib%20only-blue)
![Vanilla JS · ES6+](https://img.shields.io/badge/Vanilla%20JS-ES6%2B-green)

---

## Table of Contents

1. [Overview](#1-overview)
2. [Quick Start](#2-quick-start)
3. [File Structure](#3-file-structure)
4. [Configuring config.json](#4-configuring-configjson)
   - [4.1 App identity](#41--app-identity-app)
   - [4.2 Exam settings](#42--exam-settings-exam)
   - [4.3 Domains](#43--domains-domains)
   - [4.4 Sources](#44--sources-sources)
   - [4.5 Scenarios](#45--scenarios-scenarios)
   - [4.6 Banks](#46--banks-banks)
   - [4.7 Readiness formula](#47--readiness-formula-readiness)
5. [Writing Questions](#5-writing-questions)
   - [5.1 Schema reference](#51--schema-reference)
   - [5.2 Single vs. multi-choice](#52--single-vs-multi-choice-examples)
   - [5.3 Scenario questions](#53--scenario-questions)
   - [5.4 Multiple banks](#54--using-multiple-banks)
6. [Writing Flashcards](#6-writing-flashcards)
7. [Generating Content with AI](#7-generating-content-with-ai)
   - [7.1 Questions from a book](#71--questions-from-a-book-chapter)
   - [7.2 Flashcards from a book](#72--flashcards-from-a-book)
   - [7.3 Scenario contexts](#73--scenario-contexts)
8. [Browser Import Feature](#8-browser-import-feature)
9. [App Features Reference](#9-app-features-reference)
10. [Subject Examples](#10-subject-examples)
    - [10.1 PMP / PMBOK](#101--pmp--pmbok)
    - [10.2 AP Physics](#102--ap-physics-included-example)
    - [10.3 Mathematics / SAT Math](#103--mathematics--sat-math)
11. [Tips & Best Practices](#11-tips--best-practices)

---

## 1. Overview

The **Exam Prep Template** is a fully self-contained web application for exam preparation on *any* subject. It ships with five study tools out of the box — all driven by three simple JSON files you control.

| Feature | Description |
|---|---|
| **Question Bank** | Browse all questions by domain, filter by type, difficulty, source, or mastery level. Flag questions to revisit. |
| **Quiz Mode** | Generate timed or untimed practice papers with full control over domain focus, question type and difficulty. |
| **Scenarios** | Case-study learning: a rich context passage followed by a cluster of related questions. Great for applied exams. |
| **Flash Cards** | Spaced-learning card grid with study mode, starred / learned tracking, and per-domain filtering. |
| **Intelligence Dashboard** | Live readiness score, weak-spot detection, quiz history, domain coverage heatmap, and Weak Zone Drill. |
| **Question Import** | Load any JSON question file directly in the browser — no server restart needed. Great for experimenting. |

**Everything is configuration-driven.** You never touch `app.js` or `index.html`. You only edit three files:

- `config.json` — subject identity, domains, exam rules, scenarios
- `questions.json` — question banks
- `flashcards.json` — flash card pairs

---

## 2. Quick Start

> **Requirement:** Python 3.6+ (standard library only — no pip installs needed). Check with `python --version` or `python3 --version`.

**1. Open a terminal in the `solution_template/` folder**

On Windows: right-click the folder → *Open in Terminal*.  
On Mac/Linux: `cd path/to/solution_template`

**2. Start the server**

```bash
python server.py
```

You should see: `Exam Prep server running at http://localhost:8080`

**3. Open the app in your browser**

Navigate to `http://localhost:8080`. The app loads the physics example by default.

**4. Adapt to your subject**

Edit `config.json`, `questions.json`, and `flashcards.json` — then refresh the browser. No restart needed for content changes; only restart the server if you modify `server.py`.

> **Custom port:** `python server.py 9000` runs on port 9000 instead. Useful when 8080 is already in use.

---

## 3. File Structure

```
solution_template/
│
├── config.json         ← subject config  (YOU EDIT THIS)
├── questions.json      ← question banks  (YOU EDIT THIS)
├── flashcards.json     ← flash cards     (YOU EDIT THIS)
│
├── server.py           ← Python HTTP server (do not edit)
├── index.html          ← UI shell         (do not edit)
├── app.js              ← application logic (do not edit)
└── README.md           ← this guide
```

The three highlighted files are the only ones you need to touch. The others are the engine — leave them as-is.

### How the server API works

| Request | Returns | Source file |
|---|---|---|
| `GET /` | The app HTML page | `index.html` |
| `GET /api/config` | Full configuration object | `config.json` |
| `GET /api/flashcards` | Array of flash card objects | `flashcards.json` |
| `GET /api/banks` | List of available question banks | `config.json → banks` |
| `GET /api/questions?bank=primary` | Array of questions for that bank | `questions.json` |

**Data flow:** Browser loads → `/api/config` → `/api/flashcards` → `/api/questions?bank=primary` → App renders

---

## 4. Configuring config.json

`config.json` is the single source of truth for your exam's identity, structure, and rules.

### 4.1 — App identity (`app`)

```json
{
  "app": {
    "title":              "PMP Exam Prep",         // Browser tab title
    "logo_primary":       "Project",               // First word in top-left logo
    "logo_accent":        "Master",                // Accent word (shown in brand colour)
    "logo_suffix":        "PMP Prep",              // Text after the dash in logo
    "version":            "1",                     // Increment when Q count changes significantly
    "localStorage_prefix": "pmpprep_"             // Namespaces all saved data (unique per subject!)
  }
}
```

> **Important:** `localStorage_prefix` must be unique for each subject you run on the same machine/browser. If two subjects share a prefix, their quiz history and question stats will collide.

### 4.2 — Exam settings (`exam`)

```json
{
  "exam": {
    "name":                 "Project Management Professional",
    "code":                 "PMP",                   // Used in export filenames
    "hero_title_line1":    "Project",               // Large hero heading — line 1
    "hero_title_accent":   "Management",            // Accent word (displayed in colour)
    "hero_title_line2":    "Professional · PMP",    // Hero heading — line 2
    "hero_description":    "Complete question bank covering all PMBOK domains.",
    "pass_score":          65,                      // % required to pass (shown in results)
    "full_exam_questions": 180,                     // Questions in the "Simulate Full Exam" run
    "full_exam_time_minutes": 230                   // Timer for the full exam simulation
  }
}
```

### 4.3 — Domains (`domains`)

Domains are the subject areas of your exam. Each domain gets its own colour, weight, and section in the Question Bank. You can have as few as 1 or as many as you need — the UI adapts automatically.

```json
{
  "domains": [
    { "name": "People",               "weight": "42%", "color": "#c45e08" },
    { "name": "Process",              "weight": "50%", "color": "#1a5fa8" },
    { "name": "Business Environment", "weight": "8%",  "color": "#1a7835" }
  ]
}
```

The **order matters**: domain index 0 = first entry. When you write questions, the `d` field references this index (0, 1, 2, …). The `weight` string is display-only — it is also used to allocate questions in the *Simulate Full Exam* mode (must be a percentage string like `"42%"`).

> **Colour picker:** Use any CSS hex colour. For good contrast, pick distinct mid-tone hues. Recommended palette: `#c45e08` (amber), `#1a5fa8` (blue), `#1a7835` (green), `#6d28d9` (purple), `#c8251e` (red).

### 4.4 — Sources (`sources`)

Sources are short codes that label where each question came from. They appear as small badges in the Question Bank and can be filtered.

```json
{
  "sources": {
    "TB":  "Textbook",
    "PP":  "Past Papers",
    "REV": "Review Guide",
    "AI":  "AI Generated"
  }
}
```

In `questions.json`, each question can then use `"src": "TB"` to identify its origin.

### 4.5 — Scenarios (`scenarios`)

Scenarios are rich case-study passages. Questions tagged with `"s": 0` belong to the first scenario, `"s": 1` to the second, and so on. If your exam has no case studies, set this to an empty array `[]`.

```json
{
  "scenarios": [
    {
      "title":       "Hospital Expansion Project",
      "color":       "#c45e08",
      "domains":     "People · Process",
      "description": "You are the project manager for a 24-month hospital expansion. Budget is $12M. The client has just requested a scope change that would add 3 months to the schedule. Stakeholders are misaligned..."
    }
  ]
}
```

### 4.6 — Banks (`banks`)

A bank is a named set of questions inside `questions.json`. Most subjects need only one bank. Add a second if you want to separate, for example, a "Foundation" set from an "Advanced" set.

```json
{
  "banks": [
    {
      "id":          "primary",              // Must match the key in questions.json
      "label":       "PMP Primary Bank",     // Shown in the Quiz Mode selector
      "description": "600 exam-style questions"
    },
    {
      "id":    "foundation",
      "label": "Foundation Concepts"
    }
  ]
}
```

### 4.7 — Readiness formula (`readiness`)

The Intelligence Dashboard calculates a *readiness score* using a weighted blend of three signals. You can tune the weights and change the verdict labels to match your exam's culture.

```json
{
  "readiness": {
    "weights": {
      "cumulative": 0.55,  // All-time accuracy across every question attempted
      "recent":     0.30,  // Average score of last 3 quiz sessions
      "coverage":   0.15   // % of questions attempted at least once (must sum to 1.0)
    },
    "verdicts": [
      { "min": 85, "label": "EXAM READY"   },
      { "min": 70, "label": "NEARLY THERE" },
      { "min": 50, "label": "IN PROGRESS"  },
      { "min":  0, "label": "EARLY STAGE"  }
    ]
  }
}
```

---

## 5. Writing Questions

### 5.1 — Schema reference

Each question in `questions.json` is an object in an array. Here is the complete field reference:

| Field | Type | Required? | Description |
|---|---|---|---|
| `d` | integer | **REQUIRED** | Domain index (0-based) matching your `config.json → domains` array position |
| `type` | string | **REQUIRED** | `"single"` for one correct answer, `"multi"` for multiple correct answers |
| `q` | string | **REQUIRED** | The question stem text |
| `opts` | string[] | **REQUIRED** | Array of answer option texts (typically 4, maximum 7). Do not include A/B/C letters — the app adds them |
| `ans` | integer[] | **REQUIRED** | Array of 0-based indices of the correct option(s). Single-choice: `[0]`. Multi: `[0, 2]` |
| `exp` | string | **REQUIRED** | Explanation shown after revealing the answer. Plain text; basic HTML like `<strong>` is supported |
| `src` | string | optional | Source code key from `config.json → sources` (e.g. `"TB"`). Omit if not tracking sources |
| `difc` | string | optional | Difficulty: `"easy"`, `"med"`, or `"hard"`. Used for filtering and badge display |
| `s` | integer | optional | Scenario index (0-based). Only include for scenario questions — general questions must *not* have this field |

### 5.2 — Single vs. multi-choice examples

**Single-choice example:**

```json
{
  "d":    0,
  "type": "single",
  "src":  "TB",
  "difc": "med",
  "q":    "A project manager notices that a key stakeholder is consistently absent from status meetings. What should the project manager do FIRST?",
  "opts": [
    "Escalate the issue to the project sponsor",
    "Schedule a one-on-one meeting to understand the stakeholder's concerns",
    "Remove the stakeholder from the distribution list",
    "Document the absences in the project log and continue"
  ],
  "ans": [1],
  "exp": "The first step is always to understand the root cause before escalating or taking action. A private conversation surfaces the underlying concern — workload, relevance, or scheduling conflict — and preserves the relationship."
}
```

**Multi-choice example:**

```json
{
  "d":    1,
  "type": "multi",
  "difc": "hard",
  "q":    "Which of the following are inputs to the Develop Project Charter process? (Select all that apply.)",
  "opts": [
    "Business case",
    "WBS dictionary",
    "Agreements",
    "Enterprise environmental factors",
    "Stakeholder register"
  ],
  "ans": [0, 2, 3],
  "exp": "Inputs to Develop Project Charter are: Business documents (business case, benefits management plan), Agreements, EEFs, and OPAs. The WBS dictionary and Stakeholder register are outputs of later processes."
}
```

> **Answer index:** `ans` uses the position in the `opts` array (0 = first option, 1 = second, etc.). The app shuffles options on display but tracks the original indices — so always reference the original position, not A/B/C labels.

### 5.3 — Scenario questions

Scenario questions are identical to regular questions but include an `"s"` field that links them to a scenario defined in `config.json → scenarios`.

```json
{
  "d":    0,
  "type": "single",
  "s":    0,          // Links to scenarios[0] in config.json
  "q":    "The scope change requested by the client will add 3 months to the schedule. The project manager should FIRST...",
  "opts": [
    "Reject the change request immediately to protect the timeline",
    "Perform an integrated change control assessment",
    "Approve the change to maintain client satisfaction",
    "Request additional budget before analysing the impact"
  ],
  "ans": [1],
  "exp": "All changes go through Integrated Change Control — assess impact on scope, time, cost, quality, risk, and resources before deciding."
}
```

> **Index ordering:** General questions (without `"s"`) must come *before* scenario questions in the array. Never re-order existing questions — the app stores per-question stats by array index. Only append new questions at the end.

### 5.4 — Using multiple banks

```json
{
  "primary": [
    // ... your main exam questions
  ],
  "foundation": [
    // ... introductory / concept-check questions
  ]
}
```

Both banks must also be declared in `config.json → banks` with matching `id` values. The Quiz Mode dropdown will show both, and stats are tracked separately per bank.

---

## 6. Writing Flashcards

`flashcards.json` is a flat array of card objects. Each card has a question side and an answer side, plus a domain index so cards can be filtered by topic.

| Field | Type | Required? | Description |
|---|---|---|---|
| `d` | integer | **REQUIRED** | Domain index (same 0-based scale as questions) |
| `q` | string | **REQUIRED** | The question / prompt shown on the front of the card |
| `a` | string | **REQUIRED** | The answer / explanation on the back. Supports basic HTML: `<strong>`, `<em>`, `<code>`, `<br>` |

**Example:**

```json
[
  {
    "d": 0,
    "q": "What is the purpose of a project charter?",
    "a": "<strong>Formally authorises the project</strong> and gives the project manager authority to apply organisational resources. It documents: project purpose, measurable objectives, high-level requirements, summary milestones, pre-approved budget, and sponsor approval."
  },
  {
    "d": 1,
    "q": "Define the critical path.",
    "a": "The <strong>longest sequence of dependent activities</strong> from project start to finish. Any delay on a critical path activity delays the whole project. Float = 0 on all critical path activities."
  }
]
```

> **Formatting tip:** Bold the key term or core answer immediately at the start of the `a` field. This makes Study Mode more effective — the student sees the answer anchor before reading the detail.

---

## 7. Generating Content with AI

The fastest way to populate a new subject is to paste book chapters or notes into Claude (or any capable LLM) and ask it to generate JSON directly in the question/flashcard schema. Below are battle-tested prompts you can use or adapt.

### 7.1 — Questions from a book chapter

```
You are an expert exam question writer. I will give you a passage from a textbook.
Generate 15 exam-style multiple-choice questions based on the content below.

Output a valid JSON array. Each question must use this exact schema:
{
  "d": 0,          // domain index — I will correct this after
  "type": "single" or "multi",
  "src": "TB",     // source code
  "difc": "easy" | "med" | "hard",
  "q": "question stem",
  "opts": ["Option A text", "Option B text", "Option C text", "Option D text"],
  "ans": [0],      // 0-based index of correct option(s)
  "exp": "clear explanation of why the answer is correct and why the others are wrong"
}

Rules:
- For "multi" questions, set "type": "multi" and include 2-3 correct answers in "ans"
- Each explanation must be self-contained (assume reader cannot see the question)
- Wrong options must be plausible — avoid obviously absurd distractors
- Mix difficulty: aim for 5 easy, 7 medium, 3 hard
- Output ONLY the JSON array — no prose before or after

--- TEXTBOOK PASSAGE BELOW ---
[PASTE YOUR CHAPTER TEXT HERE]
```

Copy the output, save it as a `.json` file, and either:
- Paste its contents into `questions.json` under your bank key, or
- Use the **Import** button in the app header to load it directly in the browser without touching files.

> **Batch by chapter:** Generate questions per chapter and accumulate them. After review, paste all arrays into `questions.json` and correct the `d` (domain) field to match your config's domain indices.

### 7.2 — Flashcards from a book

```
You are creating study flashcards for an exam. Read the passage below and identify
the 12 most important concepts, definitions, formulas, or rules a student must memorise.

For each, create a flashcard as a JSON object:
{
  "d": 0,     // domain index — I will correct this
  "q": "concise question or prompt (max 15 words)",
  "a": "answer using HTML: wrap key terms in <strong>, secondary info in <em>"
}

Rules:
- The "q" side should be a question, definition prompt, or 'What is X?' style prompt
- The "a" side: lead with the key answer in <strong></strong>, then add context
- Keep answers under 60 words
- Output ONLY a JSON array — no other text

--- PASSAGE ---
[PASTE YOUR TEXT HERE]
```

### 7.3 — Scenario contexts

```
Write a realistic exam scenario description for the following topic: [YOUR TOPIC].

The description should:
- Be 3-5 sentences long
- Set up a concrete, believable situation a practitioner would face
- Introduce 2-3 specific constraints or complications
- Be written in second person ("You are...")
- Not reveal answers to specific questions — just establish context

Output plain text only.
```

> **Quality review:** Always review AI-generated questions before using them. Check that: (a) the correct answer is unambiguously correct, (b) wrong options are plausible but clearly wrong on reflection, (c) the explanation is accurate and educational.

---

## 8. Browser Import Feature

The **Import** button in the top header lets you load a JSON question file directly into the running app — without touching `questions.json` on disk and without restarting the server.

**1. Prepare a JSON file**

Either a plain array: `[{...question...}, {...question...}]`  
Or a bank object: `{"mybankid": [{...}, {...}]}`

**2. Click Import in the app header** — a modal dialog opens.

**3. Select your file** — the app reads the file and shows a preview: *"✓ Ready to load 42 questions."*

**4. Click "Load Questions"** — the Question Bank, Quiz Mode, and all filters update instantly. Stats are reset for the new session.

> **Session only:** Imported questions are not saved to disk. If you refresh the page, the app reloads from `questions.json`. To make questions permanent, paste them into `questions.json`.

This feature is ideal for:
- Testing AI-generated questions before committing them to the file
- Sharing a question set with a student without giving them server access
- Quick chapter-by-chapter study sessions using per-chapter JSON files

---

## 9. App Features Reference

### Question Bank

The default view. All questions are grouped by domain and collapsed. Each domain can be expanded independently. Filter bar at the top lets you combine: domain, type (single/multi), source, difficulty, mastery level, and flagged status. The *Weak Zone Drill* button (in Quiz Mode → Intelligence panel) auto-selects the 25 questions you answered most incorrectly.

### Quiz Mode

- **Generate Paper** — pick domain focus, question type, difficulty, count, and time limit. Questions are weighted toward ones you've got wrong before.
- **Instant Feedback** — toggle on to see right/wrong immediately after each answer instead of at the end.
- **Simulate Full Exam** — generates exactly `full_exam_questions` questions (from config) allocated proportionally across domains by their weights, with the full exam timer.
- **Results** — score ring, per-domain breakdown, and a detailed review of every question with your answer vs. the correct one.

### Scenario Mode

Shows scenario cards, each with a descriptive context block and its associated questions in expandable accordions. You can reveal individual answers or all at once. The *Generate Quiz for this Scenario* button launches a quiz restricted to that scenario's questions.

### Flash Cards

Card grid with domain tab filtering. Click a card to reveal the answer. Star cards to revisit. Mark as learned when confident. **Study Mode** presents cards one-by-one full-screen — navigate with arrow buttons and mark each card as "Got it" or skip.

### Intelligence Dashboard

Shown at the top of Quiz Mode. Calculates a readiness score (0–100) using the weighted formula from `config.json → readiness`. Shows: overall coverage, per-domain accuracy bars, recent quiz spark-line, and a ranked list of weak domains with flagged questions.

### Progress Export / Import

The **Data** button (header) opens a modal to export all quiz history, question stats, flashcard state, flagged questions, and preferences to a JSON file — and import them back later. Useful for backing up progress or transferring between devices.

### Dark Mode

The **Dark** toggle in the header switches to a dark theme. Preference is saved to the browser.

---

## 10. Subject Examples

### 10.1 — PMP / PMBOK

```json
{
  "app": {
    "title": "PMP Exam Prep",
    "logo_primary": "Project", "logo_accent": "Master",
    "logo_suffix": "PMP Prep",
    "version": "1",
    "localStorage_prefix": "pmpprep_"
  },
  "exam": {
    "name": "Project Management Professional",
    "code": "PMP",
    "hero_title_line1": "Project",
    "hero_title_accent": "Management",
    "hero_title_line2": "Professional · PMP",
    "hero_description": "Complete PMBOK 7 question bank across all performance domains.",
    "pass_score": 65,
    "full_exam_questions": 180,
    "full_exam_time_minutes": 230
  },
  "domains": [
    { "name": "Stakeholders",       "weight": "10%", "color": "#c45e08" },
    { "name": "Team",               "weight": "16%", "color": "#1a5fa8" },
    { "name": "Development Approach","weight": "8%", "color": "#1a7835" },
    { "name": "Planning",           "weight": "11%", "color": "#6d28d9" },
    { "name": "Project Work",       "weight": "9%",  "color": "#c8251e" },
    { "name": "Delivery",           "weight": "23%", "color": "#0e7490" },
    { "name": "Measurement",        "weight": "11%", "color": "#92400e" },
    { "name": "Uncertainty",        "weight": "12%", "color": "#5b21b6" }
  ],
  "sources": { "PMBOK": "PMBOK Guide", "ECO": "Exam Content Outline", "PP": "Past Papers" },
  "scenarios": [
    { "title": "Hospital Expansion Project", "color": "#c45e08",
      "domains": "Stakeholders · Planning · Delivery",
      "description": "You are PM for a 24-month, $12M hospital expansion..." }
  ],
  "banks": [{ "id": "primary", "label": "PMP Master Bank" }],
  "readiness": {
    "weights": { "cumulative": 0.55, "recent": 0.30, "coverage": 0.15 },
    "verdicts": [
      { "min": 85, "label": "EXAM READY" }, { "min": 70, "label": "NEARLY THERE" },
      { "min": 50, "label": "IN PROGRESS" }, { "min": 0, "label": "EARLY STAGE" }
    ]
  }
}
```

### 10.2 — AP Physics (included example)

The template ships with a working AP Physics configuration. Run it as-is to see the app in action, then replace the content with your subject.

### 10.3 — Mathematics / SAT Math

```json
{
  "app": { "title": "SAT Math Prep", "localStorage_prefix": "satmath_" },
  "exam": {
    "pass_score": 650,
    "full_exam_questions": 44,
    "full_exam_time_minutes": 70
  },
  "domains": [
    { "name": "Algebra",                 "weight": "35%", "color": "#c45e08" },
    { "name": "Advanced Maths",          "weight": "35%", "color": "#1a5fa8" },
    { "name": "Problem-Solving & Data",  "weight": "15%", "color": "#1a7835" },
    { "name": "Geometry & Trigonometry", "weight": "15%", "color": "#6d28d9" }
  ]
}
```

---

## 11. Tips & Best Practices

### Start small, grow iteratively

Begin with 20–30 questions across all domains and a handful of flashcards. Verify the app loads correctly and the domain distribution looks right. Then expand chapter by chapter. It is much easier to catch a schema error early with 30 questions than at 300.

### Balance domain distribution

The Intelligence Dashboard and Exam Simulation both rely on having enough questions per domain. Aim to have at least 30–40 questions per domain for the readiness score to be meaningful. The per-domain coverage bars in the dashboard make imbalances obvious.

### Write good explanations — they are the learning

The explanation shown after revealing an answer is the most educational moment in the app. A good explanation:
- States *why* the correct answer is correct
- Explains *why the plausible wrong answers are wrong*
- Adds one piece of context the question stem did not provide

### Use difficulty tags strategically

Tag roughly 30% easy, 50% medium, 20% hard. This lets your student build confidence with easy questions, spend most time on medium, and use hard questions to test genuine mastery. The Quiz Mode difficulty filter and the Weak Zone Drill both leverage these tags.

### Validate your JSON before refreshing

A single missing comma in `questions.json` will prevent the app from loading. Use a JSON validator before saving:
- Online: paste into [jsonlint.com](https://jsonlint.com)
- VS Code: it highlights JSON errors inline automatically
- Command line: `python -c "import json; json.load(open('questions.json'))"`

### Backup progress before updating question counts

Question stats are stored by array index. If you add questions in the middle of the array (not at the end), existing per-question stats will be misaligned. Always **append** new questions to the end of each bank, and use the **Data → Export** feature to back up before any major restructure.

### Running multiple subjects simultaneously

You can run separate instances on different ports:

```bash
cd subject_physics && python server.py 8080
cd subject_pmp     && python server.py 8081
```

Each subject gets its own browser tab. As long as each `config.json` has a unique `localStorage_prefix`, their data won't interfere.

---

*Open the app at `http://localhost:8080` after running `python server.py`*
