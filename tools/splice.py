"""Put the freshly built JS and Tailwind CSS (tools/dist/index.html) into the root index.html, keeping fonts, meta and the card DB loader."""
import re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
built = (root / 'tools/dist/index.html').read_text()
js = re.search(r'<script type="module"[^>]*>(.*?)</script>', built, re.S).group(1)
css = re.search(r'<style[^>]*>(.*?)</style>', built, re.S).group(1)
p = root / 'index.html'; s = p.read_text()
# the Tailwind sheet is the <style> that holds the preflight reset; the Mana font sheet starts with @font-face
m = next(m for m in re.finditer(r'<style>(.*?)</style>', s, re.S) if not m.group(1).startswith('@font-face'))
s = s[:m.start(1)] + css + s[m.end(1):]
m = re.search(r'<script type="module">(.*?)</script>(?=[^<]*$|$)', s, re.S) or re.search(r'<script type="module">(.*)</script>', s, re.S)
s = s[:m.start(1)] + js + s[m.end(1):]
p.write_text(s); print('index.html', len(s))
