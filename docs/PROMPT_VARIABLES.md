# Prompt variables reference

Status: CHG-0142, base 48cabf0. Source of truth for the list is `src/lib/factory/prompt-variables.ts`; `tests/factory-prompt-variables.test.ts` fails if a variable there is missing from this file. Keep both in step.

Use this document to tune prompts with an LLM. The **Copy brief for an LLM** button in the AI agent box builds a shorter version of this for one step, with the current prompt included. Paste either into the LLM, then ask it to review the prompt and rewrite it using the variables.

## How variables work

A variable is a readable name in double braces, for example `{{company}}` or `{{dossier_reality_gap}}`. A prompt is a template. Before each run the app replaces every variable with the stored information of that name, then adds the step's fixed output rules after the prompt. The model never sees the braces.

Rules:

- Names are lower case letters and underscores only. Write them exactly as listed below.
- A name that the step does not fill in is refused when the prompt is saved, and the Save prompt button stays disabled while the prompt holds one.
- Missing information is replaced by words such as `(not supplied)` or `(none recorded)`, never left blank. Tell the model in the prompt how to treat these, for example "label an assumption and do not invent facts".
- Do not paste stored information into the prompt by hand. The variable carries it, and stays current when the account or project changes.
- Do not repeat the fixed output rules. The app adds them, and an edited prompt cannot remove them.
- `{{red_lines}}` is optional. The client red lines are always in the prompt: they go where `{{red_lines}}` is placed, or at the end when it is not.
- A prompt can hold up to 20,000 characters. Long variables use tokens and can dilute the prompt, so use only what the step needs. Dossier sections are cut at 3,000 characters each.

## Where variables work today

Variables are filled in for the three "Generate from AI" research prompts. Each one has its own short list plus the shared list further down.

| Step (slot) | Own variables |
|---|---|
| Commission objective (`research:commission-objective`) | `{{company}}` `{{product}}` `{{website}}` `{{market}}` `{{timing}}` `{{audience}}` `{{goal}}` `{{constraints}}` `{{product_url}}` |
| Product or service (`research:commission-product`) | `{{company}}` `{{product}}` `{{website}}` `{{market}}` `{{timing}}` `{{variant}}` `{{audience}}` `{{product_url}}` |
| Brand expression (`research:commission-brand`) | `{{company}}` `{{product}}` `{{product_url}}` `{{website}}` `{{sub_brand}}` `{{market}}` `{{timing}}` `{{format}}` |

All three also accept every variable marked "shared" below (`social_links`, `brand_purpose`, `known_for`, `red_lines`, the eight `dossier_` variables and the six `_answers`, `_rules` and `claim_limits` variables).

The other steps do not take variables yet. Their prompts are written in the AI agent box and the app adds their context in code. They are listed at the end so a prompt tuned for one of them is written against what it really receives.

## Customer account

| Variable | Meaning | Edited in |
|---|---|---|
| `{{company}}` | The business name on the customer account. | Customer account, Business details |
| `{{website}}` | The company website. Says (none supplied) when blank. | Customer account, Business details |
| `{{social_links}}` | One line per social account, as platform: link. Says (none supplied) when there are none. Shared. | Customer account, Business details |
| `{{brand_purpose}}` | The typed brand purpose. Given only after a producer authorises AI to read the typed text on the account; otherwise it says it is not available. Shared. | Customer account, Brand purpose |
| `{{known_for}}` | The typed text on what the brand is known for. Same authorisation rule. Shared. | Customer account, Brand purpose |
| `{{red_lines}}` | Every client red line as [category] text (reason). Says (none recorded) when empty. Shared. | Customer account, Red lines |

## Brand Intelligence dossier

All shared. Each is one section of the finished dossier on the customer account, cut at 3,000 characters. When the account has no finished dossier the value says Brand Intelligence has not been run; when the dossier lacks that section it says (not available). Plan: send a digest instead of the cut text once digests exist.

| Variable | Dossier section | Contains |
|---|---|---|
| `{{dossier_assumption}}` | 0 | The one assumption or contradiction about the brand that most needs checking. Written last. |
| `{{dossier_reality_gap}}` | 1 | What the brand says about itself against how people really see it, and the tension between the two. |
| `{{dossier_offering}}` | 2 | The product range and prices, practical quirks of the offer and the competitive frame. |
| `{{dossier_audience}}` | 3 | The real customer groups, where they are, and how and when they use the brand. |
| `{{dossier_visual_look}}` | 4 | The brand's visual codes, how each channel looks and feels, and clichés to retire. |
| `{{dossier_voice}}` | 5 | How the brand speaks: voice, vocabulary, and how tone shifts by channel. |
| `{{dossier_guardrails}}` | 6 | Anti-patterns to avoid and the cues to build on. |
| `{{dossier_red_lines}}` | 7 | Taboos and risks inferred from the brand's history, marked as stated or inferred. |

Edited in: the Brand Intelligence dossier on the customer account (run again to change it).

## Project details

| Variable | Meaning | Edited in |
|---|---|---|
| `{{product}}` | The specific offer this project is about. When blank it asks the AI to identify the options and label an assumption. | Projects, Inputs, Project details |
| `{{product_url}}` | The product page link. Says (none supplied) when blank. | Projects, Inputs, Project details |
| `{{sub_brand}}` | The sub-brand or collection. Says (none supplied) when blank. | Projects, Inputs, Project details |
| `{{market}}` | The target market. When blank it asks the AI to infer and label it. | Projects, Inputs, Project details |
| `{{timing}}` | The campaign timing or season. Says (not supplied) when blank. | Projects, Inputs, Project details |
| `{{format}}` | The proposed campaign format. Says (not specified) when blank. | Projects, Inputs, Project details |
| `{{variant}}` | Always says (not specified) today. No project field feeds it yet. | Not entered anywhere |
| `{{constraints}}` | Always says (none supplied) today. No project field feeds it yet. | Not entered anywhere |
| `{{goal}}` | Your answer to why the client commissioned the work, or if blank your measure of success. Says (unknown) when both are blank. Left blank in the product prompt. | Projects, Inputs, Objective |
| `{{audience}}` | One line per age group saved for direction: the name, age range and the first 400 characters of the "who" answer. Says (unknown) when none. | Projects, Inputs, Audience |

## Saved project answers

All shared.

| Variable | Meaning | Edited in |
|---|---|---|
| `{{objective_answers}}` | Every answer on the Commission objective input, one line each. Says (no answers entered) when empty. Each answer is cut at 3,000 characters. | Projects, Inputs, Objective |
| `{{product_answers}}` | Every answer on the Product input. Same format. | Projects, Inputs, Product |
| `{{brand_answers}}` | Every answer on the Brand expression input. Same format. | Projects, Inputs, Brand expression |
| `{{preserve_and_change_rules}}` | What must be kept, what can change or is out of character, and the example that went too far. Says (none recorded) when empty. | Projects, Inputs, Brand expression |
| `{{audience_answers}}` | The saved audience answers for each age group selected for direction: who buys and influences, motivations, words they use, what puts them off, reach. Each answer is cut at 1,500 characters. Says (none saved) when empty. | Projects, Inputs, Audience |
| `{{claim_limits}}` | What the product may and may not claim and the proof points creative can use, from the Product AI notes. Says so when Generate from AI has not been run on the Product input. | Projects, Inputs, Product, AI notes |

## Steps that do not take variables yet

These build their context in code. Prompts for them cannot hold variables and are saved as written. What each step receives today is shown in the AI agent box under "Information for this prompt".

| Step (slot) | What it receives today |
|---|---|
| Intended audience (`synthesis:intended-audience`) | Business name and website, red lines, the whole dossier (each section up to 8,000 characters), the objective, product and brand answers (3,000 each) and the preserve and change lists. Not the project details. No web search. |
| References, Script, Sheets, Project information (`synthesis:video-references`, `-script`, `-sheets`, `-project-info`) | A shared pack: red lines, the dossier (each section 3,000 characters), project details, the saved answers, the chosen age group's audience answers (1,500 each), accepted references, and the style reference. Script and Sheets add the approved script; Project information writes the summary that every later step reads. |
| Story Bible, Scenecraft, Voicesheet, Director beats (`synthesis:video-story-bible`, `-scene-craft`, `-voice-sheet`, `-director-beats`) | The accepted Project information summary and the accepted earlier creative steps, plus the style reference and image names. Not the original inputs, so anything not in the summary is lost. |
| Technical prompt, Shotcaller, Magicut (`synthesis:video-technical`, `-shotcaller`, `-magicut`) | The Project information summary, the accepted beats (this clip and its neighbours when segmented), the Story Bible, Scenecraft and Voicesheet, the style reference and the selected images. |
| Older prompts step (`synthesis:video-prompts`) | The shared pack plus accepted references, script, sheets and image names. Not part of the current plan. |

## Asking an LLM to improve a prompt

1. Open the AI agent box for the step and click **Copy brief for an LLM**.
2. Paste it into the LLM. It contains the rules above, the variables this step can use, the ones it cannot, the fixed output rules and the current prompt.
3. Ask: "Review the current prompt, then rewrite it using the variables where they improve the result."
4. Paste the rewritten prompt into the Prompt box. Save prompt stays disabled if it holds a name the step does not fill in.
5. Run Generate from AI on a real project and read the result before relying on the change. Saved prompts apply to every project, and each save is a new version you can return to.
