# Kujon

Aplikacja webowa (PWA) do nauki na sprawdzian w stylu Duolingo. Działa w całości w przeglądarce: bez serwera, bez kont, offline.

1. Uczeń dodaje sprawdzian: przedmiot, temat, datę, docelową ocenę i priorytet.
2. Aplikacja generuje polecenie dla czatu AI (ChatGPT / Claude / Gemini). Uczeń wkleja je razem z notatkami.
3. Odpowiedź czatu (JSON) wkleja się z powrotem, a Kujon układa codzienne lekcje.

Na start jest przycisk „wypróbuj na przykładzie” z gotowym zestawem z biologii.
Zestaw można udostępnić klasie linkiem, bo całe zadania są zakodowane w adresie.

## Jak planuje naukę

- Każde zadanie ma model pamięci: stabilność `S` w dniach, a szansa przypomnienia po `t` dniach wynosi `R = 0.9^(t/S)`.
  Powtórki zwiększają `S`, mocniej, gdy wypadają blisko zapomnienia. Błąd zmniejsza `S`.
- Odstępy są przycięte do daty sprawdzianu, a ostatnia powtórka zawsze wypada dzień przed nim.
  Docelowa ocena ustala wymagany poziom pamięci i zakres materiału (na 2–4 bez zadań najtrudniejszych).
- Planer symuluje kolejne dni do sprawdzianu i dzieli dzienny limit czasu między przedmioty
  według priorytetu i bliskości terminu. Pokazuje przewidywaną ocenę „teraz” i „z planem”
  oraz ostrzega, gdy czasu nie wystarczy.

## Uruchomienie lokalne

```sh
python3 -m http.server 8000   # potem http://localhost:8000
```

Publikacja: dowolny hosting plików statycznych, np. GitHub Pages (Settings → Pages → Deploy from branch → `main` / root).
