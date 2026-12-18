# /// script
# dependencies = ["fonttools[woff]==4.69.1"]
# ///
"""Generate portable lockups with outlined Space Grotesk glyphs."""
from pathlib import Path
from subprocess import run
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

brand = Path('web/brand')
font = instantiateVariableFont(TTFont('web/vendor/space-grotesk.woff2'), {'wght': 670})
glyphs = font.getGlyphSet()
pen = SVGPathPen(glyphs)
x = 69
scale = 41 / font['head'].unitsPerEm
for char in 'OpenExplora':
    glyph = glyphs[font.getBestCmap()[ord(char)]]
    glyph.draw(TransformPen(pen, (scale, 0, 0, -scale, x, 46)))
    x += glyph.width * scale - 1.85
mark = (brand / 'orbit.svg').read_text().split('</title>')[1].split('</svg>')[0]
negative = mark.replace('#003946','#086f78').replace('#005764','#acf3de')
for suffix, emblem, ink in [('',mark,'#162f30'),('-inverse',negative,'#f6fbf8')]:
    lockup = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {int(x)+3} 64"><title>OpenExplora</title><g transform="scale(.5)">{emblem}</g><path fill="{ink}" d="{pen.getCommands()}"/></svg>'
    path=brand/f'wordmark{suffix}.svg'
    path.write_text(lockup)
    run(['rsvg-convert','-w','1536',str(path),'-o',str(path.with_suffix('.png'))],check=True)
    if suffix:
        (brand/'orbit-inverse.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><title>OpenExplora</title>{emblem}</svg>')
run(['rsvg-convert','-w','1024',str(brand/'orbit.svg'),'-o',str(brand/'orbit.png')],check=True)
