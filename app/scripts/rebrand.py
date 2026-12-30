#!/usr/bin/env python3
"""
Yogurt's tree, renamed to Faisselle: what .github/workflows/sync-yogurt.yml runs on every new Yogurt before merging it,
so a Yogurt change merges into Faisselle without conflicting on the name. It does only the mechanical part of the
rename; everything else Faisselle changed is in Faisselle's own commits.

  python3 app/scripts/rebrand.py [repository root]   (prints how many files it changed)
  python3 app/scripts/rebrand.py --check            (changes nothing; lists what it would change, fails if any)

Rules:
- "Yogurt" as a whole word becomes "Faisselle". Names inside identifiers (YogurtApi, AboutYogurt), YOGURT_ variables and
  the yogurt-* helpers are internal and stay.
- A line that already names Faisselle, or says "rebrand: keep", is left alone: it is Faisselle's own (credits, the folder
  migration). Yogurt's own lines never name Faisselle, so this never keeps an old name by mistake. A line naming Frigade
  keeps the word Yogurt (it credits Yogurt).
- Yogurt's links (github.com/FrigadeHQ/yogurt, yogurt.so) become Faisselle's repository; its Discord stays its own.
- A file with "rebrand: keep-file" in it is left alone.
- so.yogurt.* (the app and its helpers) becomes com.katak95.faisselle.*, and the few fixed points below follow.
- Running it twice changes nothing (test/rebrand.test.ts checks it on Faisselle itself).
"""
import re
import sys
from pathlib import Path

GLOBS = ['app/src/**/*', 'app/e2e/**/*', 'app/test/**/*', 'app/native/**/*', 'app/scripts/**/*', 'app/build/*.sh', 'app/build/*.nsh', 'app/build/*.svg',
         'app/build/*.plist', 'app/resources/about/*', '.github/workflows/*', 'docs/**/*', 'README.md', 'THIRD_PARTY_NOTICES.md',
         'app/electron-builder.yml', 'app/playwright.config.ts']
SKIP_EXT = {'.png', '.icns', '.ttf', '.wav', '.zip', '.jpg', '.jpeg', '.webp', '.ico', '.lock', '.pdf', '.gif', '.mp4'}
SKIP_DIRS = {'node_modules', 'target', 'out', 'dist', '.git'}
# a whole word; an escape just before it (the n of \\n in a string) doesn't make it part of another word
WORD = re.compile(r'(?:(?<![A-Za-z0-9_])|(?<=\\[nrt]))Yogurt(?![A-Za-z0-9_])')
OURS = re.compile(r'Faisselle|Frigade')

# exact replacements, file by file: the places where the name is not just the word
FIXED = {
    'app/electron-builder.yml': [
        ('  owner: FrigadeHQ\n  repo: yogurt', '  owner: katak95\n  repo: faisselle'),
        ('extraMetadata:\n  name: yogurt', 'extraMetadata:\n  name: faisselle'),
        ('# Linux: `yogurt` becomes a launcher', '# Linux: `faisselle` becomes a launcher'),
        ('  executableName: yogurt\n', '  executableName: faisselle\n'),
        ('but the window is "yogurt".', 'but the window is "faisselle".'),
    ],
    'app/build/linux-launcher.sh': [('(yogurt-bin)', '(faisselle-bin)'), ('exec "$here/yogurt-bin" "$@"', 'exec "$here/faisselle-bin" "$@"')],
    'app/scripts/linux-launcher.cjs': [
        ('on Linux, `yogurt` becomes build/linux-launcher.sh and Electron moves to yogurt-bin', 'on Linux, `faisselle` becomes build/linux-launcher.sh and Electron moves to faisselle-bin'),
        ('on `yogurt`: they belong', 'on `faisselle`: they belong'),
    ],
    'app/src/main/detect.ts': [("win32: ['yogurt-audio.exe', 'yogurt.exe'], linux: ['yogurt-audio', 'yogurt', 'Faisselle'] }",
                                "win32: ['yogurt-audio.exe', 'faisselle.exe'], linux: ['yogurt-audio', 'faisselle', 'faisselle-bin', 'Faisselle'] }")],
    'app/test/detect.test.ts': [("[['win32', ['yogurt-audio.exe', 'yogurt.exe']], ['linux', ['yogurt-audio', 'yogurt', 'Faisselle']]]",
                                 "[['win32', ['yogurt-audio.exe', 'faisselle.exe']], ['linux', ['yogurt-audio', 'faisselle', 'faisselle-bin', 'Faisselle']]]")],
    'app/src/shared/project.ts': [("export const projectWebsite = 'https://yogurt.so'", "export const projectWebsite = 'https://github.com/katak95/faisselle'"),
                                  ("export const projectRepository = 'https://github.com/FrigadeHQ/yogurt'", "export const projectRepository = 'https://github.com/katak95/faisselle'")],
    'app/src/shared/exportNotes.ts': [("'[Faisselle](https://yogurt.so)'", "'[Faisselle](https://github.com/katak95/faisselle)'")],
    'app/test/exportNotes.test.ts': [(r'\(https:\/\/yogurt\.so\)', r'\(https:\/\/github\.com\/katak95\/faisselle\)')],
    'app/test/aboutYogurt.test.ts': [('href="https://github.com/FrigadeHQ/yogurt"', 'href="https://github.com/katak95/faisselle"')],
    'app/test/share.test.ts': [("urls: ['https://yogurt.so']", "urls: ['https://github.com/katak95/faisselle']")],
    # electron-builder adds the app's name to a chosen install folder that doesn't contain it: the check's folder names it
    'app/scripts/windows-installer-check.py': [("APP_DIR = Path(r'C:\\YogurtTest\\app')", "# electron-builder adds the app's name to a chosen folder that doesn't contain it already: this one does\nAPP_DIR = Path(r'C:\\FaisselleTest\\app')")],
    # the Mac app's UUID is a hash of its identifier: Faisselle's, as Python's uuid.uuid5 gives it
    'app/test/macUuid.test.ts': [("toBe('0d85195c34515340a0bf891a38e63e06')", "toBe('33d56d32332657a785ed2801afba522b')")],
}
# whole-file word swaps for files that name the Linux binary
FIXED_WORDS = {'app/test/linuxLauncher.test.ts': [("'yogurt'", "'faisselle'")]}


REPO = 'https://github.com/katak95/faisselle'
DISCORD = '\0discord\0'


def rename_text(text: str, test: bool = False) -> str:
    out = []
    for line in text.split('\n'):
        # Faisselle's own lines: they name Faisselle, or say to keep them (the credits to Yogurt)
        if 'Faisselle' in line or 'rebrand: keep' in line:
            out.append(line); continue
        # The encrypted sharing service and its legal pages are hosted by upstream, not GitHub.
        if re.search(r"(?:share-api\.yogurt\.so|yogurt\.so/(?:s/|sharing\b|privacy\b|terms\b)|shareLink\('https://yogurt\.so')", line):
            out.append(line); continue
        # Yogurt's links are Faisselle's: its repository and its website (Faisselle has no website: the repository)
        # (but Yogurt's Discord stays Yogurt's: Faisselle has none)
        line = line.replace('https://yogurt.so/discord', DISCORD)
        line = line.replace('https://github.com/FrigadeHQ/yogurt', REPO).replace('https://yogurt.so', REPO)
        # a test expecting the website's name, as the app shows it, sees the repository's host
        if test:
            # the same in an escaped regex (https:\/\/yogurt\.so), then the bare host name
            line = line.replace(r'https:\/\/yogurt\.so', r'https:\/\/github\.com\/katak95\/faisselle').replace(r'yogurt\.so', r'github\.com')
            line = line.replace('yogurt.so', 'github.com')
        line = line.replace(DISCORD, 'https://yogurt.so/discord')
        out.append(line if 'Frigade' in line else WORD.sub('Faisselle', line))
    return '\n'.join(out).replace('so.yogurt.', 'com.katak95.faisselle.')


def rebrand(root: Path, check: bool = False) -> list:
    changed = []
    for g in GLOBS:
        for p in sorted(root.glob(g)):
            rel = p.relative_to(root).as_posix()
            if not p.is_file() or p.suffix.lower() in SKIP_EXT or SKIP_DIRS & set(p.relative_to(root).parts):
                continue
            if rel in ('app/scripts/rebrand.py', 'app/scripts/brand.py'):
                continue
            try:
                s = p.read_text()
            except UnicodeDecodeError:
                continue
            if 'rebrand: keep-file' in s:
                continue
            t = rename_text(s, test=rel.startswith(('app/test/', 'app/e2e/')))
            for a, b in FIXED.get(rel, []):
                t = t.replace(a, b)
            for a, b in FIXED_WORDS.get(rel, []):
                t = t.replace(a, b)
            if t != s:
                if not check:
                    p.write_text(t)
                changed.append(rel)
    return changed


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if a != '--check']
    check = '--check' in sys.argv[1:]
    root = Path(args[0] if args else Path(__file__).resolve().parents[2])
    files = rebrand(root, check)
    # --check: what would change, and a failing exit when anything would
    if check:
        print('\n'.join(files))
        sys.exit(1 if files else 0)
    print(len(files))
