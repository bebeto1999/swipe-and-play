/**
 * Store package: a Capacitor scaffold around the exported HTML, as one zip. The creator runs the
 * steps in README-STORE.md on a computer; mMiner never touches the stores.
 */
import { strToU8, zipSync } from 'fflate';
import type { Project } from '../core/schema';
import { slugify } from './sizes';

/** com.mminer.shuttlerush: letters and digits only, valid for Android package names and iOS bundle ids. */
export function appIdFor(name: string): string {
  let s = slugify(name).replace(/-/g, '');
  if (!s || /^[0-9]/.test(s)) s = `g${s}`;
  return `com.mminer.${s}`;
}

export function capacitorConfig(project: Project) {
  return {
    appId: appIdFor(project.name),
    appName: project.name,
    webDir: 'www',
    server: { androidScheme: 'https' },
    android: { allowMixedContent: false },
  };
}

export function storePackageJson(project: Project) {
  return {
    name: slugify(project.name),
    version: '1.0.0',
    private: true,
    description: `${project.name}, made with mMiner. Wrapped for the app stores with Capacitor.`,
    scripts: {
      'cap:add:android': 'cap add android',
      'cap:add:ios': 'cap add ios',
      'cap:sync': 'cap sync',
      'cap:open:android': 'cap open android',
      'cap:open:ios': 'cap open ios',
    },
    dependencies: {
      '@capacitor/core': '^6',
      '@capacitor/android': '^6',
      '@capacitor/ios': '^6',
    },
    devDependencies: {
      '@capacitor/cli': '^6',
    },
  };
}

export function storeReadme(project: Project, hasIcon: boolean): string {
  const id = appIdFor(project.name);
  return `# ${project.name}: store package

This folder wraps your exported game (www/index.html) as a native app with Capacitor.
Everything runs on your computer; nothing is sent to mMiner.

You need Node.js 18 or newer. Android needs Android Studio. iOS needs a Mac with Xcode.

## Android

1. npm install
2. npx cap add android
3. npx cap sync
4. npx cap open android
5. In Android Studio: Build > Generate Signed Bundle / APK > Android App Bundle. Create a keystore the first time and keep it safe: every update must be signed with the same key.
6. Upload the .aab in Google Play Console.

## iOS (on a Mac)

1. npm install
2. npx cap add ios
3. npx cap sync
4. npx cap open ios
5. In Xcode: pick your team under Signing & Capabilities, then Product > Archive and Distribute App.
6. Upload to App Store Connect.

## Icon

${hasIcon ? 'icon.png (512 px) is in this folder. Android Studio: right-click res > New > Image Asset. Xcode: drop it on AppIcon in Assets.' : 'There is no icon yet. Set one in mMiner > Export > Checks, export again, and the package will contain icon.png.'}

## Store rules and fees

Google Play charges a one-time developer fee, Apple a yearly one; both review every build, which can take days.
Fill in the privacy answers truthfully: this game stores its saved variables on the device and sends nothing anywhere.

## Updating

Export the game again in mMiner, replace www/index.html, run npx cap sync, then build and upload a new version
with a higher version number (android/app/build.gradle and the Xcode target). App id: ${id}.
`;
}

export interface StorePackageInput {
  html: string;
  /** PNG bytes of the icon, when the project has one. */
  iconPng?: Uint8Array;
}

/** The zip bytes. */
export function buildStorePackage(project: Project, input: StorePackageInput): Uint8Array {
  const files: Record<string, Uint8Array> = {
    'www/index.html': strToU8(input.html),
    'capacitor.config.json': strToU8(JSON.stringify(capacitorConfig(project), null, 2) + '\n'),
    'package.json': strToU8(JSON.stringify(storePackageJson(project), null, 2) + '\n'),
    'README-STORE.md': strToU8(storeReadme(project, !!input.iconPng)),
    '.gitignore': strToU8('node_modules/\nandroid/\nios/\n'),
  };
  if (input.iconPng) files['icon.png'] = input.iconPng;
  return zipSync(files, { level: 6 });
}

export function storePackageFilename(project: Project): string {
  return `${slugify(project.name)}-store.zip`;
}
