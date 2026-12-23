# The X28 LuCI theme (`luci-theme-x28`)

Bootstrap's stylesheet with a glass layer on top: sidebar (a drawer on narrow screens), Auto/Light/Dark from the header, an X28
dashboard on Status > Overview. `luci-theme-bootstrap` stays installed. The package is optional (`x28-base` does not depend on it).

## Switch back to Bootstrap

If the web UI breaks, over SSH:

```sh
uci set luci.main.mediaurlbase=/luci-static/bootstrap && uci commit luci
```

The dashboard is part of the package, not of the theme, so it stays (and reads the modem once a minute per open tab) until `opkg remove luci-theme-x28`. After removing the
package, run the command above if the theme is still selected (LuCI itself falls back to another theme when the files are gone).

## Your own background

Replace `/www/luci-static/x28/bg.jpg` (keep it under 200 KB). A package upgrade puts the shipped picture back. Without the file a
gradient shows.

## What it remembers

The theme choice and which text messages were read are kept in the browser (`localStorage`), not on the router.

## Not yet in the image

The image build lives in mralinp/x28-flasher, which does not know this package yet. Install it from the feed or a built ipk.

## Not verified on hardware

That the templates render on a unit (install with an SSH session open, then load the login page before closing it), the dashboard on a real modem (the 5G band comes from `x28-modem-status` cell lines), `thermal_zone0` being `soc_max` and its
read permission through rpcd, traffic counters of the 5G interface, Passwall2 pages, a firmware upgrade from the new UI, and
removal or upgrade of the package on a unit.
