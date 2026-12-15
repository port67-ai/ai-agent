# Prompt variables reference

Status: CHG-0143, CHG-0144 and CHG-0145. Source of truth for the list is `src/lib/factory/prompt-variables.ts`; `tests/factory-prompt-variables.test.ts` fails if a variable there is missing from this file. Keep both in step.

Use this document to tune prompts with an LLM. The **Copy brief for an LLM** button in the AI agent box builds a shorter version of this for one step, with the current prompt included. Paste either into the LLM, then ask it to review the prompt and rewrite it using the variables.

## How variables work

A variable is a readable name in double braces, for example `{{company}}` or `{{dossier_reality_gap}}`. A prompt is a template. Before each run the app replaces every variable with the stored information of that name, then adds the step's fixed output rules after the prompt. The model never sees the braces.

Rules:

- Names are lower case letters and underscores only. Write them exactly as listed below.
- A name that the step does not fill in is refused when the prompt is saved, and the Save prompt button stays disabled while the prompt holds one.
- Missing information is replaced by words such as `(not supplied)`, `(none recorded)` or `(not accepted yet)`, never left blank. Tell the model in the prompt how to treat these, for example "label an assumption and do not invent facts".
- Do not paste stored information into the prompt by hand. The variable carries it, and stays current when the account or project changes.
- Do not repeat the fixed output rules. The app adds them, and an edited prompt cannot remove them.
- The client red lines are always sent, inside the locked rules block (below) that the app adds after every prompt. `{{red_lines}}` only repeats them where you want emphasis.
- A prompt can hold up to 20,000 characters. Long variables use tokens and can dilute the prompt, so use only what the step needs. Dossier sections are cut at 3,000 characters each.
- Video work (`{{project_information}}`, `{{story_bible}}` and the rest) shows `(not accepted yet)` until you accept that step, so a draft is never fed forward.
- Since CHG-0145 the default prompts use variables (except Shotcaller, Magicut and the older prompts step). A prompt you saved yourself keeps your text; press Reset to original in the AI agent box to take the new default.

## The locked rules block

The app builds one block of rules in code and adds it, unchanged, after the prompt of every AI step (all three research prompts, the audience agent and every video step). No model writes or rewrites it. It holds, in this order, leaving out any part that is empty:

1. Client red lines, verbatim from the customer account (always present; says none recorded when empty).
2. Must be kept: the project's preserve list.
3. Out of character, never do; then any unsorted can-change-or-out-of-character entries (treated as out of character unless the brief clearly allows them); then Can change.
4. Went too far: the example to stay clear of.
5. Brand guardrails from research: dossier section 6, cut at 3,000 characters.
6. Researched red lines: dossier section 7, cut at 3,000 characters.

It tells the model the rules override everything else in the prompt and the data. Prompts refer to it as "the LOCKED RULES that follow this prompt". There is no variable for it because it is always there. Edit what it holds on the customer account (red lines), the Brand expression input (preserve, change, went too far) or by running Brand Intelligence again (sections 6 and 7).

## Which steps take which variables

Two sets are named here to keep the table short.

- **Project set:** `{{company}}` `{{website}}` `{{product}}` `{{market}}` `{{timing}}` `{{product_url}}` `{{sub_brand}}` `{{format}}` `{{goal}}`
- **Account and answers set:** `{{social_links}}` `{{brand_purpose}}` `{{known_for}}` `{{red_lines}}`, the eight `{{dossier_...}}` variables, `{{objective_answers}}` `{{product_answers}}` `{{brand_answers}}` `{{preserve_and_change_rules}}` `{{claim_limits}}`

| Step (slot) | Variables it fills in |
|---|---|
| Commission objective (`research:commission-objective`) | `{{company}}` `{{product}}` `{{website}}` `{{market}}` `{{timing}}` `{{audience}}` `{{goal}}` `{{constraints}}` `{{product_url}}`, the account and answers set, and `{{audience_answers}}` |
| Product or service (`research:commission-product`) | `{{company}}` `{{product}}` `{{website}}` `{{market}}` `{{timing}}` `{{variant}}` `{{audience}}` `{{product_url}}`, the account and answers set, and `{{audience_answers}}` |
| Brand expression (`research:commission-brand`) | `{{company}}` `{{product}}` `{{product_url}}` `{{website}}` `{{sub_brand}}` `{{market}}` `{{timing}}` `{{format}}`, the account and answers set, and `{{audience_answers}}` |
| Intended audience (`synthesis:intended-audience`) | Project set, account and answers set, `{{age_group}}` |
| References (`synthesis:video-references`) | Project set, account and answers set, `{{audience}}` `{{audience_answers}}` `{{age_group}}` `{{style_reference}}` `{{image_library}}` |
| Script (`synthesis:video-script`) | References, plus `{{accepted_references}}` |
| Sheets (`synthesis:video-sheets`) | Script, plus `{{approved_script}}` |
| Project information (`synthesis:video-project-info`) | Sheets, plus `{{accepted_sheets}}` |
| Story Bible (`synthesis:video-story-bible`) | `{{company}}` `{{website}}` `{{product}}` `{{market}}` `{{timing}}` `{{dossier_visual_look}}` `{{dossier_voice}}` `{{red_lines}}` `{{preserve_and_change_rules}}` `{{claim_limits}}` `{{age_group}}` `{{audience_answers}}` `{{project_information}}` `{{style_reference}}` `{{accepted_references}}` `{{approved_script}}` `{{accepted_sheets}}` `{{image_library}}` |
| Scenecraft (`synthesis:video-scene-craft`) | Story Bible, plus `{{story_bible}}` |
| Voicesheet (`synthesis:video-voice-sheet`) | Scenecraft, plus `{{scenecraft}}` |
| Director beats (`synthesis:video-director-beats`) | Voicesheet, plus `{{voicesheet}}` |
| Technical prompt (`synthesis:video-technical`) | Director beats, plus `{{director_beats}}` |
| Shotcaller, Magicut (`synthesis:video-shotcaller`, `synthesis:video-magicut`) | None. These are the model skills the technical prompt follows. |
| Older prompts step (`synthesis:video-prompts`) | None. Not part of the current plan. |

A step cannot read work that comes after it, so for example Script cannot use `{{director_beats}}`.

The later video steps (Story Bible onwards) are designed to read the accepted Project information, not the original inputs, which is how information gets lost. The originals are offered as variables so a prompt can bring back what matters, at the cost of more tokens.

## Customer account

| Variable | Meaning | Edited in |
|---|---|---|
| `{{company}}` | The business name on the customer account. | Customer account, Business details |
| `{{website}}` | The company website. Says (none supplied) when blank. | Customer account, Business details |
| `{{social_links}}` | One line per social account, as platform: link. Says (none supplied) when there are none. | Customer account, Business details |
| `{{brand_purpose}}` | The typed brand purpose. Given only after a producer authorises AI to read the typed text on the account; otherwise it says it is not available. | Customer account, Brand purpose |
| `{{known_for}}` | The typed text on what the brand is known for. Same authorisation rule. | Customer account, Brand purpose |
| `{{red_lines}}` | Every client red line as [category] text (reason). Says (none recorded) when empty. | Customer account, Red lines |

## Brand Intelligence dossier

Each is one section of the finished dossier on the customer account, cut at 3,000 characters. When the account has no finished dossier the value says Brand Intelligence has not been run; when the dossier lacks that section it says (not available). Plan: send a digest instead of the cut text once digests exist.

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

| Variable | Meaning | Edited in |
|---|---|---|
| `{{objective_answers}}` | Every answer on the Commission objective input, one line each. Says (no answers entered) when empty. Each answer is cut at 3,000 characters. | Projects, Inputs, Objective |
| `{{product_answers}}` | Every answer on the Product input. Same format. | Projects, Inputs, Product |
| `{{brand_answers}}` | Every answer on the Brand expression input. Same format. | Projects, Inputs, Brand expression |
| `{{preserve_and_change_rules}}` | What must be kept, what can change or is out of character, and the example that went too far. Says (none recorded) when empty. | Projects, Inputs, Brand expression |
| `{{audience_answers}}` | The saved audience answers: who buys and influences, motivations, words they use, what puts them off, reach. In the research prompts, for every age group selected for direction; in the audience and video steps, for the age group of the run. Each answer is cut at 1,500 characters. Says (none saved) when empty. | Projects, Inputs, Audience |
| `{{claim_limits}}` | What the product may and may not claim and the proof points creative can use, from the Product AI notes. Says so when Generate from AI has not been run on the Product input. | Projects, Inputs, Product, AI notes |

## Age group and video work so far

Only the audience agent and the video steps fill these.

| Variable | Meaning | Edited in |
|---|---|---|
| `{{age_group}}` | The age group this run is for, with its age range, and a note when it includes people under 18. | Projects, Video steps (the age group you chose) |
| `{{style_reference}}` | The cinematic style fields, notes and recreation prompt from the screenshot analysed for the project. Says (no style reference saved) when there is none. | Video steps, Project assets |
| `{{accepted_references}}` | The references you accepted, one line each: palette, composition, camera, look, lens and why. Says (none accepted yet) when there are none. | Video steps, References |
| `{{approved_script}}` | The saved script or narrative, with its title. Says (no script saved) when there is none. | Video steps, Scripting |
| `{{accepted_sheets}}` | The accepted character, product, location and prop sheets, one line each. Says (none accepted yet) when there are none. | Video steps, Scripting |
| `{{image_library}}` | One line per project image: its @name, category, title and description, plus its never-change features when it has a detailed asset profile (CHG-0147). The model sees these words, never the picture. Says (none uploaded) when empty. | Video steps, Project assets |
| `{{project_information}}` | The accepted summary the AI wrote from the project inputs. Says (not accepted yet) until you accept it. | Video steps, Video generation |
| `{{story_bible}}` | The accepted Story Bible: the story, characters and world. Says (not accepted yet) until you accept it. | Video steps, Video generation |
| `{{scenecraft}}` | The accepted scene plan. Says (not accepted yet) until you accept it. | Video steps, Video generation |
| `{{voicesheet}}` | The accepted plan for voices and dialogue. Says (not accepted yet) until you accept it. | Video steps, Video generation |
| `{{director_beats}}` | The accepted beats. When the project is split into clips, one beat for each clip (any multiple of 5 seconds). Says (not accepted yet) until you accept it. | Video steps, Video generation |

## What each step also receives from the code

Variables add to this. They do not replace it. The code always gives each step its data block, and the fixed output rules come last.

| Step | Data the code always sends |
|---|---|
| Every step | The locked rules block, after the prompt and before the fixed output rules. |
| Research prompts | Only what the prompt holds. |
| Intended audience | Business name and website, red lines, the whole dossier (each section up to 8,000 characters), the age group, the objective, product and brand answers (3,000 each) and the preserve and change lists. |
| References, Script, Sheets | A shared pack: red lines, the dossier (each section 3,000 characters), project details, the saved answers, the chosen age group's audience answers (1,500 each), accepted references and the style reference. Script and Sheets add the approved script. |
| Project information | The shared pack, which it summarises for every later step. |
| Story Bible, Scenecraft, Voicesheet, Director beats | The accepted Project information summary and the accepted earlier creative steps, plus the style reference and image names. |
| Technical prompt | The Project information summary, the accepted beats (this clip and its neighbours when segmented), the Story Bible, Scenecraft and Voicesheet, the style reference and the selected images. |

## Asking an LLM to improve a prompt

1. Open the AI agent box for the step and click **Copy brief for an LLM**.
2. Paste it into the LLM. It contains the rules above, the variables this step can use, the ones it cannot, the fixed output rules and the current prompt.
3. Ask: "Review the current prompt, then rewrite it using the variables where they improve the result."
4. Paste the rewritten prompt into the Prompt box. Save prompt stays disabled if it holds a name the step does not fill in.
5. Run the step on a real project and read the result before relying on the change. Saved prompts apply to every project, and each save is a new version you can return to.
