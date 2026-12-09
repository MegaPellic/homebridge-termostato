import importlib.util
import ipaddress
import os
import sys
import struct
import subprocess
import tempfile
import unittest

sys.dont_write_bytecode = True  # niente __pycache__ dentro scripts/ (finirebbe nel pacchetto)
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

    def test_prefisso_lunghezza_non_valida(self):
        self.assertEqual(m.leggi_annuncio(ra(rio("fd00::", lung=200), rio("fd9f:2814:e209::"))), [("fd9f:2814:e209::/64", 64)])

    def test_scegli_tiene_attuale(self):
        self.assertEqual(m.scegli(["fe80::b", "fe80::a"], "fe80::b"), "fe80::b")
        self.assertEqual(m.scegli(["fe80::b", "fe80::a"], "fe80::c"), "fe80::a")
        self.assertEqual(m.scegli(["fe80::b"], None), "fe80::b")

    def test_non_tocca_rete_locale(self):
        locale = "fd09:a3db:f757::/64 dev eth0  proto kernel  metric 256  expires 7043sec pref medium\n"
        self.assertIsNone(m.da_impostare(["fe80::6b4:feff:fe8d:de9a"], locale))

    def test_da_impostare(self):
        attuale = "fd9f:2814:e209::/64 via fe80::a dev eth0  metric 1024  pref medium\n"
        self.assertIsNone(m.da_impostare(["fe80::a", "fe80::b"], attuale))
        self.assertEqual(m.da_impostare(["fe80::b"], attuale), "fe80::b")
        self.assertEqual(m.da_impostare(["fe80::b"], ""), "fe80::b")


class TestLanciatore(unittest.TestCase):
    def test_ripiego_se_python_non_trova_annunci(self):
        # python3 finto riesce senza annunci, ip finto non ha strade: il ripiego deve aggiungerla
        with tempfile.TemporaryDirectory() as d:
            for nome, corpo in (("python3", "exit 0"), ("ip", 'echo "$@" >> "{}/ip.log"'.format(d))):
                f = os.path.join(d, nome)
                with open(f, "w") as fh:
                    fh.write("#!/bin/sh\n" + corpo + "\n")
                os.chmod(f, 0o755)
            env = dict(os.environ, PATH=d + ":/bin:/usr/bin")
            subprocess.run(["sh", os.path.join(QUI, "..", "scripts", "rotta-thread.sh")], env=env, check=True)
            with open(os.path.join(d, "ip.log")) as fh:
                self.assertIn("-6 route replace fd9f:2814:e209::/64", fh.read())


if __name__ == "__main__":
    unittest.main()
