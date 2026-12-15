# Blender-assisted video production

## Step by step: who does what

Each step has one input from you, one output, and one next step. The panel under **Technical generation prompt** shows a "Step N of 6" line that follows the handoff status, so the screen always says what to do next. Any problem appears in a red banner that stays until dismissed.

| Step | You do | Where | Claude or the app does | You get | Next |
|---|---|---|---|---|---|
| 1. Generate the prompt | Tick **Enable Blender**, choose clip and mode, press **Generate Claude prompt**, then **Copy** or **Download** | Port67.ai | Builds the prompt from your approved project; copying opens the handoff (status: exported) | The Claude prompt | Step 2 |
| 2. Build in Claude and Blender | Paste the prompt into Claude (desktop app, Blender connected). Review the stills and blockout video. Ask for changes until right | Claude | Claude inspects Blender, builds the scene, camera and blocking, renders previews | A previs you approve by eye | Step 3, or pause |
| 2b. Pause (optional) | Type `SAVE BLENDER CHECKPOINT` in Claude. Paste its resume notes into **Checkpoint resume notes**, press **Record checkpoint** | Claude, then Port67.ai | Claude saves the .blend and writes resume notes | A saved checkpoint | Return later: open the .blend, tell Claude to resume, press **Resume external work** |
| 3. Finalise | Type `FINALISE BLENDER HANDOFF` in Claude | Claude | Claude saves manifest.json and every file into one folder and zips it as `port67_blender_return_r<revision>.zip` | One zip and its path on your computer | Step 4 |
| 4. Import | Press **Import return package** and choose the zip (or select manifest.json and all files together) | Port67.ai | Checks the manifest, then uploads each listed file by name; lists anything missing, refused or ignored | Status: received; warnings if any | Step 5 |
| 5. Approve | Read the changes and continuity notes, upload any missing file, tick the continuity box, press **Approve reconciliation** | Port67.ai | Applies the approved revision (status: approved) | An approved Blender return | Step 6 |
| 6. Technical prompt | Generate the technical prompt for the clip and download its ZIP | Port67.ai | Adds the approved stills as numbered image references and writes the camera and blocking into the prompt as words | The technical ZIP for Higgsfield | Upload to Higgsfield |

What reaches Higgsfield: the approved still frames (as image references) and the camera, lens and movement as written text. The .blend, the build script and the blockout MP4 stay as your record. You may attach the MP4 yourself in Higgsfield as a video reference if the chosen engine accepts video; the application does not send it.

If an import fails: scroll to the top of the page. The red banner names the field that did not match. The most common cause is a copied identity value (such as `sourceRevision` or `handoffId`) that differs from the exported prompt. Ask Claude to write the manifest again, copying the identity values exactly from section B of the prompt.

## Producer workflow

1. Open **Video generation → Technical generation prompt** for an approved project and audience. Enable **Blender spatial control** and choose the clip and mode. Duration and aspect ratio come from the approved pipeline. FPS defaults to 24.
2. Generate, view, then copy or download the complete Claude prompt. Paste it into the Claude conversation with the configured Blender MCP connection. Export opens an outstanding handoff in Port67.ai.
3. Use **SAVE BLENDER CHECKPOINT** in Claude when pausing. Record the checkpoint location and resume steps in Port67.ai. On return, open the saved project and handoff. **REVIEW PRODUCTION CHANGES** requests a comparison in the Claude conversation.
4. Type **FINALISE BLENDER HANDOFF**. Claude saves the manifest and files in one folder and zips them as `port67_blender_return_r<revision>.zip`. Use **Import return package** to upload that one zip (or select `manifest.json` and all the files together). The manifest is checked first, then each listed file is uploaded by filename; anything missing, refused or not listed is shown as a warning, and a missing file can still be uploaded to its own slot. Importing only the manifest, then uploading each file, still works. A partial manifest can list available files and missing dependencies. Import a new increasing revision to correct a return; keep the same asset ID, filename and type only for files whose bytes should carry forward.
5. Compare the original beat, field changes and opening, closing and adjoining shot notes. Confirm continuity and approve the return. When upstream work has changed, compare the stale export with the current creative stages and generate a new handoff. The older evidence remains in history.
6. Generate the model-specific technical prompt and use the existing ZIP output with its numbered references. After accepting the technical prompt and generating externally, use **Review generated clip continuity** to approve an actual ending frame with its camera, subject, lighting, object and environment state. For a dependent clip, select the requirement for that approved ending frame. The next ZIP attaches it as a generic image reference.
7. Use **Browse reusable Blender assets** to include approved rigs, layouts and linked appearance references in another export. To allow reuse in other projects under the same customer, enable reuse on the source handoff. Download assets from the browser before handing them to Claude.

## Template and timing

`blender-prompt.ts` owns the deterministic Markdown and template version. The export includes accepted Project Information, Story Bible, Scene Craft, Voice Sheet, current and adjacent Director beats, approved production learnings, scoped appearance asset metadata and continuity preferences. It teaches tool discovery, camera interpretation, proxy choreography, iterative inspection, versioned scene construction and the three conversation commands. Changes to template or return shape require versioning. Historical prompts are stored as authored.

The source is identified by the commission, stable VideoPlan ID and clip slot, and a hash of the current source key, duration, ratio and accepted stage revisions. The ID survives upstream edits. Handoff ID and returned revision disambiguate exports and returns. Render seconds equal target seconds plus two handle intervals. Visible contribution equals target seconds minus incoming overlap. The timeline uses one-based inclusive Blender frames and half-open seconds; at 24 fps ten seconds occupy frames 1–240. An incoming overlap belongs to the later clip. Use the same Blender timeline for connected shots where appropriate. Select the preceding-approval requirement for dependent clips. The dependent export pins the approved upstream Blender closing state and requires a fresh handoff if that upstream approval changes.

## Return manifest v1

The complete worked JSON structure is embedded in each prompt. The API validates the following fields and discards unknown properties.

| Fields | Contract |
| --- | --- |
| schemaVersion, templateVersion | Integer 1 and exact exported template version |
| projectId, sceneId, shotId, handoffId, sourceRevision | Exact export identity and approved source token |
| returnedRevision, createdAt, blenderVersion | Increasing positive integer, ISO UTC timestamp, reported Blender version |
| targetDuration, renderedDuration, fps, resolution, aspectRatio | Export settings and observed resolution. Rendered duration includes handles, while target duration is the approved clip duration. |
| shot | Text fields cameraPosition, cameraHeight, cameraAngle, cameraMovement, lens, subjectMovement, subjectPosition, timing, lighting, composition, environment and transition. Detailed transforms/keyframes belong in the editable scene or reproduction script. |
| beats | Consecutive visible frame ranges with local start/end seconds, camera, subject, object, composition, end state and next-beat relationship. |
| revisedPrompt, changeLog, resume, limitations, learnings | Approved-return candidate text, production changes, reproduction steps, unresolved issues and project-local lessons |
| outputs | Flat filenames, unique stable asset IDs and role. Required roles depend on mode and selected passes. |
| assets | Optional semantic registry entries with a stable item ID, kind, purpose, containing output ID and optional approved project appearance-image ID. |
| dependencies | Asset ID, detail, and available or missing status |
| continuity | Status review or matched, opening, closing, and next-shot impact |

Files are capped at 40 MiB for blend and blockout, 8 MiB for images and 1 MiB for Python. The manifest is bounded by the existing JSON API. Filenames are restricted to flat ASCII names. PNG, JPEG, WebP and MP4 have validated type and header dimensions. MP4 container duration must agree within one frame. Blender and Python files are served as attachments. The server does not decode video frames or execute external files. Blender version, exact render FPS and dependency availability are producer attestations.

## State and storage

A generated export transitions through exported, in-progress, checkpoint, received and approved. A return remains incomplete while required roles, files or dependencies are missing. Approvals pin the exact return revision in a transaction. The original prompt, returned prompt, ShotSpec and uploaded assets survive disabling and abandonment. Regenerating a stale handoff retains the historical export. Accepted stage changes invalidate related technical drafts through the existing pipeline. Pending Blender work prevents technical generation for that clip while the option is enabled.

The VideoPlan metadata is stored in the existing customer video workspace. It uses the repository document size limit and fails atomically when that workspace fills. The same private Firebase Storage bucket or local development file store serves originals under `blender-handoffs/{customer}/{commission}/{uuid}.{ext}`. The server derives the path from the authorised route and saved metadata. Uploads are write-once and downloads are private. Producers and admins already have workspace access under the existing staff policy. Client projects cannot resolve another project's production file by ID. Backup of the Factory repository and its private file store should be coordinated.

## Video capabilities

The supported contract is the existing manual prompt and ordered reference export for MAGI-2, Seedance 2.5 and HappyWan. These are repository target names. They are separate from the metered provider used to draft the technical prompt. The app supplies text plus supported generic image references using each target's alias format. Project appearance references take priority in the existing attachment limit; approved Blender stills follow in order. Unsupported passes remain downloadable with the handoff. True endpoint conditioning, subject-specific conditioning, video references and video-to-video, extension, depth and masks have no automated route here. Provider-specific resolution and input limits beyond the app's documented contract require live verification. The manual tools can change capabilities independently.

## Limits and follow-up

The project registry derives approved entries from immutable return revisions. Cross-project catalogue visibility requires explicit same-customer sharing. The feature keeps production learnings project-local. An agency-wide learning catalogue and measured cost-per-approved-second reporting need additional workflow and governance. Live Claude MCP and external generation require producer acceptance. Future automation can add verified first/last inputs or video adapters through the existing metered gateway with explicit transfer authorisation.
