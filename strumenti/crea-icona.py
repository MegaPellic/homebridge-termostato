"""Genera pannello/icona.png (180x180): sfumatura arancione con l'anello della ghiera. Solo libreria standard."""
import math, struct, zlib, sys, os

LATO, SS = 180, 4                      # sovracampionamento 4x4 per bordi morbidi
C, R, SPESS = 90, 54, 15               # centro, raggio e spessore dell'anello
A0, A1 = 135, 135 + 270                # arco di 270° come la ghiera
A_POMELLO = 135 + 270 * 0.62           # posizione del pomello

def sfondo(x, y):
    k = (x + y) / (2 * LATO)
    a, b = (0xff, 0x9f, 0x0a), (0xff, 0x6a, 0x00)
    return tuple(a[i] + (b[i] - a[i]) * k for i in range(3))

def nell_arco(x, y):
    dx, dy = x - C, y - C
    d = math.hypot(dx, dy)
    ang = math.degrees(math.atan2(dy, dx)) % 360
    rel = (ang - A0) % 360
    if rel <= A1 - A0 and abs(d - R) <= SPESS / 2:
        return True
    for a in (A0, A1):                  # estremità arrotondate
        px, py = C + R * math.cos(math.radians(a)), C + R * math.sin(math.radians(a))
        if math.hypot(x - px, y - py) <= SPESS / 2:
            return True
    return False

def nel_pomello(x, y):
    px, py = C + R * math.cos(math.radians(A_POMELLO)), C + R * math.sin(math.radians(A_POMELLO))
    return math.hypot(x - px, y - py) <= SPESS * 0.85

righe = bytearray()
for y in range(LATO):
    righe.append(0)
    for x in range(LATO):
        bianco = 0
        for sy in range(SS):
            for sx in range(SS):
                fx, fy = x + (sx + .5) / SS, y + (sy + .5) / SS
                if nel_pomello(fx, fy): bianco += 1
                elif nell_arco(fx, fy): bianco += .45
        k = bianco / (SS * SS)
        r, g, b = sfondo(x, y)
        righe += bytes(round(c + (255 - c) * k) for c in (r, g, b))

def blocco(tipo, dati):
    return struct.pack(">I", len(dati)) + tipo + dati + struct.pack(">I", zlib.crc32(tipo + dati) & 0xffffffff)

png = b"\x89PNG\r\n\x1a\n" + blocco(b"IHDR", struct.pack(">IIBBBBB", LATO, LATO, 8, 2, 0, 0, 0)) \
    + blocco(b"IDAT", zlib.compress(bytes(righe), 9)) + blocco(b"IEND", b"")
uscita = os.path.join(os.path.dirname(__file__), "..", "pannello", "icona.png")
open(uscita, "wb").write(png)
print("scritta", os.path.normpath(uscita))
