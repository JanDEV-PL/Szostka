# Kujon

Aplikacja webowa (PWA) do nauki na sprawdzian w stylu Duolingo. Działa w przeglądarce, bez własnego serwera i bez kont. Po instalacji na ekranie głównym działa też offline.

1. Uczeń podaje imię i wybiera awatar, potem dodaje sprawdzian: przedmiot, temat, datę, docelową ocenę i priorytet.
2. Aplikacja generuje polecenie dla czatu AI (ChatGPT / Claude / Gemini). Uczeń wkleja je razem z notatkami.
3. Odpowiedź czatu (JSON) wkleja się z powrotem, a Kujon układa codzienne lekcje.

Do wypróbowania jest gotowy zestaw z biologii („Wypróbuj na przykładzie”).

## Funkcje

- 6 typów zadań: fiszki, wybór ABCD, prawda/fałsz, luki, pary, kolejność. Błędy wracają w tej samej lekcji.
- Planer powtórek pod datę sprawdzianu i ocenę, dzielący dzienny limit czasu między przedmioty według priorytetu.
- Przewidywana ocena „bez dalszej nauki” i „jeśli zrobisz plan”, krzywa zapominania i ścieżka zagadnień (lekcja z jednego zagadnienia).
- XP, poziomy, seria dni i kalendarz aktywności.
- Udostępnianie zestawu linkiem: zadania są zakodowane w adresie.
- **Klasa:** ranking (tydzień / od początku) z podium i wysyłanie zestawów do całej klasy.

## Klasa: jak to działa bez serwera

Dane klasy trzyma darmowa baza Firebase Realtime Database (Google), z którą aplikacja rozmawia bezpośrednio przez REST, bez żadnego SDK.
Adres bazy jest zaszyty w linku zaproszenia, więc bazę zakłada **jedna osoba**, a reszta tylko klika link.

Zakładanie bazy (ok. 5 minut, bez karty płatniczej):

1. https://console.firebase.google.com → „Utwórz projekt” (Analytics można wyłączyć).
2. Kompilacja → Realtime Database → Utwórz bazę danych → lokalizacja Europa → tryb **zablokowany**.
3. Karta „Reguły”: wklej reguły z aplikacji (Klasa → Załóż klasę → „Kopiuj reguły”, są też w `js/classroom.js`) i opublikuj.
4. W Kujonie: Klasa → Załóż klasę → wklej adres bazy z karty „Dane” → nazwa klasy → wyślij link zaproszenia na grupę.

Reguły pozwalają czytać i zapisywać tylko `classes/{kod}`, a kod (6 znaków) jest tylko w linku.
Nie ma logowania, więc osoba z linkiem może teoretycznie zmienić wyniki. Do szkolnego rankingu to wystarcza.

## Jak planuje naukę

- Każde zadanie ma model pamięci: stabilność `S` w dniach, a szansa przypomnienia po `t` dniach wynosi `R = 0.9^(t/S)`.
  Powtórki zwiększają `S`, mocniej, gdy wypadają blisko zapomnienia. Błąd zmniejsza `S`.
- Odstępy są przycięte do daty sprawdzianu, a ostatnia powtórka wypada dzień przed nim.
  Nowy materiał uczeń poznaje w pierwszych ~60% czasu. Docelowa ocena ustala wymagany poziom pamięci i zakres materiału.
- Planer symuluje kolejne dni do sprawdzianu, dzieli limit czasu między przedmioty i ostrzega, gdy czasu nie wystarczy.

## Uruchomienie i testy

```sh
python3 -m http.server 8000      # potem http://localhost:8000
tests/run.sh                     # testy E2E (Playwright + lokalna imitacja Firebase)
```

Publikacja: dowolny hosting plików statycznych, np. GitHub Pages (Settings → Pages → Deploy from branch → `main` / root).

Czcionka Nunito: SIL Open Font License (`fonts/OFL.txt`).
