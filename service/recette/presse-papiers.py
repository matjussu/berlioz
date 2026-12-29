# Une application qui tient le presse-papiers de l'ecran d'essai, sous X11 : `presse-papiers.py <type> <fichier>`.
# Elle n'offre que ce type (et UTF8_STRING pour un texte, comme toute application X11), ecrit « pret » quand il est a elle, et le garde jusqu'a sa fin.
import sys

import gi

gi.require_version("Gdk", "3.0")
gi.require_version("Gtk", "3.0")
from gi.repository import Gdk, Gtk  # noqa: E402

genre, fichier = sys.argv[1:]
octets = open(fichier, "rb").read()
fenetre = Gtk.Window(title="presse-papiers")
fenetre.set_default_size(200, 100)
fenetre.connect("selection-get", lambda _w, demande, _i, _t: demande.set(demande.get_target(), 8, octets))
for type_offert in [genre, *(["UTF8_STRING"] if genre.startswith("text/") else [])]:
    Gtk.selection_add_target(fenetre, Gdk.SELECTION_CLIPBOARD, Gdk.Atom.intern(type_offert, False), 0)


def prendre(*_):
    if Gtk.selection_owner_set(fenetre, Gdk.SELECTION_CLIPBOARD, Gdk.CURRENT_TIME):
        print("pret", flush=True)
    return False


fenetre.connect("map-event", prendre)
fenetre.show_all()
Gtk.main()
