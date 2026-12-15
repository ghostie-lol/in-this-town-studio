# In This Town Studio

**Create Roblox-style story videos without needing Roblox Studio.**

In This Town Studio is an independent video-creation project focused on short, story-driven videos inspired by colorful, block-based game worlds. The goal is to make it easier to plan a story, build scenes, customize characters, preview the action, and export a video from one workspace.

> **Create your town. Tell your story.**

## Current version

The first browser-based editor is now in the repository.

### Available now

- Project name and story idea fields.
- Scene storyboard with add, select, and remove controls.
- Scene titles, descriptions, locations, and mood settings.
- A customizable block-style character with name, shirt color, and action.
- Live scene preview with a simple animated environment.
- Preview playback controls.
- Save and download a project as a JSON file.
- Export the current animated scene as a WebM video in supported browsers.

### Still being developed

- Turning a written prompt into a complete multi-scene story automatically.
- More detailed character customization and multiple characters.
- More locations, props, animations, and camera controls.
- Multi-scene video rendering and editing.
- User accounts, cloud project storage, and paid access.
- The final video-generation pipeline.

The current export creates an animated preview of the selected scene. It does not yet generate a complete AI-made video from a text prompt.

## How to use the editor

### 1. Run the studio and backend

Use Node.js 20 or newer:

```bash
npm install
npm start
```

Then open `http://localhost:3000`. The Node server serves the website and the private API routes together.

### 2. Name your project

Use the **Project name** field in the settings panel. Your project name is shown in the workspace sidebar.

### 3. Write your story idea

Enter the overall idea in the **Story idea** box. This is your project brief. In the current version, it is saved with the project but does not automatically generate scenes.

### 4. Edit your first scene

Use the **Selected scene** controls to change:
- Scene title and description.
- Location, such as the town square, park, school, beach, or city at night.
- Time and mood, such as daytime, sunset, night, or rain.
- Main character name, shirt color, and action.

Choose **Update scene preview** to redraw the scene.

### 5. Add more scenes

Select **Add scene** in the Storyboard panel. Click a scene to edit it. Use the arrow controls below the preview to move between scenes. Use the × control on a scene to remove it.

### 6. Preview the animation

Choose **Preview** to play the selected scene's animated preview. Choose **Pause** to stop playback.

### 7. Save your project

Choose **Save project** in the top bar. The editor downloads a JSON project file containing your project name, story idea, and scene settings. Keep this file somewhere safe so you can use it later.

### 8. Export a video

Choose an export length, then click **Export video**. The browser records the selected scene preview and downloads it as a WebM file. Video export requires a browser that supports canvas recording and the MediaRecorder API.

## Run locally

The current editor is a static browser app:

1. Download or clone this repository.
2. Open the repository folder.
3. Open `index.html` in a modern browser.

To clone it with Git:

```bash
git clone https://github.com/ghostie-lol/in-this-town-studio.git
cd in-this-town-studio
```

There is currently no build step or package installation.

## Project status

**Early prototype — active development**

This version includes the browser editor, local WebM preview export, and an Agnes-backed prompt-to-video API. Accounts, cloud project storage, billing, and multi-scene AI story generation are not implemented yet.

## Important notes

- In This Town Studio is an independent project and is not an official Roblox product.
- Roblox and related names or marks belong to their respective owners.
- Use original characters and media, or assets you have permission to use.
- Project files are downloaded to your device. The current prototype does not sync projects to an online account.

## Feedback and contributions

Suggestions, bug reports, and ideas for new editor features are welcome. As development continues, this README will be updated to match the actual features in each release.

---

**In This Town Studio — Your creativity, your town, your story.**
