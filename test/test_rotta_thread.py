import importlib.util
import ipaddress
import os
import struct
import unittest

QUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("rotta_thread", os.path.join(QUI, "..", "scripts", "rotta-thread.py"))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def ra(*opzioni):
    return bytes([134, 0, 0, 0, 64, 0, 0, 0x1e]) + bytes(8) + b"".join(opzioni)


def rio(prefisso, lung=64, vita=1800):
    return bytes([24, 2, lung, 0]) + struct.pack("!I", vita) + ipaddress.IPv6Address(prefisso).packed[:8]


class TestAnnunci(unittest.TestCase):
    def test_rio_valida(self):
        self.assertEqual(m.leggi_annuncio(ra(rio("fd9f:2814:e209::"))), [("fd9f:2814:e209::/64", 64)])

    def test_ignora_lifetime_zero(self):
        self.assertEqual(m.leggi_annuncio(ra(rio("fd9f:2814:e209::", vita=0))), [])

    def test_ignora_non_ula_e_non_64(self):
        self.assertEqual(m.leggi_annuncio(ra(rio("2001:db8::"), rio("fd00::", lung=48))), [])

    def test_salta_altre_opzioni(self):
        sllao = bytes([1, 1]) + bytes(6)
        self.assertEqual(m.leggi_annuncio(ra(sllao, rio("fd9f:2814:e209::"))), [("fd9f:2814:e209::/64", 64)])

    def test_pacchetto_troncato(self):
        self.assertEqual(m.leggi_annuncio(ra(rio("fd9f:2814:e209::"))[:20]), [])
        self.assertEqual(m.leggi_annuncio(ra(bytes([24, 0]))), [])
        self.assertEqual(m.leggi_annuncio(bytes([135]) + bytes(20)), [])

    def test_scegli_tiene_attuale(self):
        self.assertEqual(m.scegli(["fe80::b", "fe80::a"], "fe80::b"), "fe80::b")
        self.assertEqual(m.scegli(["fe80::b", "fe80::a"], "fe80::c"), "fe80::a")
        self.assertEqual(m.scegli(["fe80::b"], None), "fe80::b")


if __name__ == "__main__":
    unittest.main()
