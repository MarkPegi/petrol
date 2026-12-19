# Delovne ure

Osebni sledilnik delovnih ur. Javno dostopna stran prikazuje opravljene in prihajajoče izmene, prijavljeni skrbnik pa lahko vnose dodaja, ureja in briše.

**Živa stran:** https://markpegi.github.io/petrol/

## Kaj stran prikazuje

- Mesečni in tedenski koledarski pregled z barvnimi oznakami lokacij
- Povzetek ur (skupaj, nočne) in pričakovanega zaslužka (samo za prijavljenega skrbnika)
- Seznama prihajajočih in opravljenih izmen
- Trenutni status: ali trenutno delam in kdaj je naslednja izmena
- 12 barvnih tem za izbiro videza

Prijava (email + geslo) odklene administratorski del: obrazca za vnos izmene in lokacije, urejanje in brisanje, izvoz varnostne kopije.

## Tehnologija

- HTML, CSS, čisti JavaScript (brez ogrodij in gradbenih orodij)
- [Supabase](https://supabase.com) za shrambo podatkov (PostgreSQL) in prijavo
- Gostovanje: GitHub Pages

## Struktura
