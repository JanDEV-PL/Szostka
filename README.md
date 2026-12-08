# Inkready

Aplikacja webowa (PWA) do nauki na sprawdzian w stylu Duolingo. Działa w przeglądarce, bez własnego serwera i bez kont. Po instalacji na ekranie głównym działa też offline.

1. Uczeń podaje imię i wybiera awatar, potem dodaje sprawdzian: przedmiot, temat, datę, docelową ocenę i priorytet.
2. Aplikacja generuje polecenie dla czatu AI (ChatGPT / Claude / Gemini). Uczeń wkleja je razem z notatkami.
3. Odpowiedź czatu (JSON) wkleja się z powrotem, a Inkready układa codzienne lekcje.

Do wypróbowania jest gotowy zestaw z biologii („Wypróbuj na przykładzie”).

Nowa osoba po wpisaniu imienia przechodzi interaktywny samouczek (2 min, można pominąć): ustawia na niby sprawdzian i widzi, ile minut dziennie wyjdzie, „wysyła” notatki do czatu i wkleja zadania, rozwiązuje zadanie z wyborem i z wpisywaniem, robi powtórki na krzywej zapominania i odkrywa nagrody. Na końcu startuje przykładowy zestaw albo dodaje własny sprawdzian. Dopóki ktoś nie zrobił żadnej lekcji, ekran główny proponuje samouczek.

## Funkcje

- 9 typów zadań: fiszki, wybór ABCD, prawda/fałsz, luki, pary, kolejność, kilka poprawnych, grupy (przydziel do kategorii) i znajdź błąd. Błędy wracają w tej samej lekcji.
- Przycisk „?” przy zadaniu tłumaczy temat bez podawania odpowiedzi: pokazuje podpowiedź do zadania (pole `hint`) i lekcję z jego zagadnienia. Dobra odpowiedź po podpowiedzi liczy się jako „trudne”, więc zadanie wróci wcześniej. Wszystkie gotowe zestawy mają podpowiedzi przy każdym zadaniu.
- Do fiszki można wpisać, co się pamięta: po odsłonięciu trafione ważne słowa są zaznaczone w odpowiedzi. Nowa luka najpierw jest do wybrania z kilku słów, potem do wpisania. Co druga powtórka fiszki to wybór jej odpowiedzi, dopóki jej nie umiesz. Łatwiejsze formy liczą się słabiej, według szansy zgadnięcia.
- Wybrać to nie to samo co wiedzieć: gdy aplikacja uzna, że zadanie z wyborem umiesz (kilka trafień, pamięć trzyma ponad dzień), zamiast opcji trzeba wpisać odpowiedź. Dotyczy krótkich odpowiedzi, które da się wpisać na telefonie (bez indeksów jak H₂O czy m³); wpisana odpowiedź liczy się w pełni.
- Wpisana odpowiedź, której klucz nie przewidział (np. „CHNOPS” zamiast „CHONPS”), da się uznać przyciskiem „Mam dobrze”: liczy się jako dobra i jest odtąd zaliczana.
- **Zwierzaczek**: gra w opiekę nad własną, okrągłą postacią (7 rodzajów, kolory, oczy), bez zadań. Pokoje: kuchnia (jedzenie przeciąga się do buzi), łazienka (pocieranie i prysznic), sypialnia (gaszenie światła), pokój zabaw (balony, łapanie smakołyków, a z zadaniami pytanie za monety) i szafa (czapki, okulary, tapety). Potrzeby spadają powoli z czasem, zwierzątko nigdy nie umiera. Rośnie dzięki nauce: każda dobra odpowiedź na lekcji i każda ukończona lekcja dają monety i wiedzę, wiedza przenosi je przez 6 etapów (od Maluszka do Profesora), a kolejne etapy odblokowują jedzenie i rzeczy w sklepie: prawie 50 rzeczy od 40 do 3000 monet (czapki, rysowane okulary, rzeczy na szyję, skrzydła i peleryny, aury, tapety i do 4 ozdób w pokoju) z licznikiem kolekcji. Jedna z potrzeb to Nauka: bez lekcji zwierzaczek za nią tęskni.
- **Gry** z własnych zadań, dla starszych uczniów: **Meteory** (kosmiczna obrona: leci się pod meteor z dobrą odpowiedzią i zestrzeliwuje go, omijając skały; coraz szybciej, osłony do złapania za serię), **Tunel** (bieg na trzech torach: przed bramą trzeba wskoczyć na tor z dobrą odpowiedzią; skok nad blokami i płotkami, ruchome bloki, wzmocnienia 🛡️ tarcza, 🧲 magnes i ⏳ zwolnienie, TURBO ×2 od serii 5, strefy Neon, Lawa, Lód i Kosmos co 6 bram, z coraz bardziej krętą drogą) i **Arena** (drabinka 8 bossów: szybka odpowiedź to cios krytyczny, seria go wzmacnia, boss uderza też na swój zegar; energia z dobrych odpowiedzi daje tarczę, leczenie i cios mocy, a późniejsi bossowie ukrywają lub przestawiają odpowiedzi albo zamrażają energię; gwiazdki za zdrowie, które zostało). Meteory i Tunel działają na dotyk, przesunięcia i klawiaturę (1–3 to miejsce od lewej, strzałki). Gry i pytania u Zwierzaczka pytają tylko o to, co już było: zadania przećwiczone na lekcjach i zagadnienia, których lekcję przeczytano. Odblokowują się po pierwszej lekcji. Jedna punktacja, gwiazdki, rekordy i lista pomyłek; XP z gier: 2 za dobrą odpowiedź, najwyżej 30 na grę i 60 dziennie; Zwierzaczek dostaje monetę za każde 100 punktów (do 40 na grę i 150 dziennie). Gry nie zmieniają planu ani modelu pamięci.
- Sprawdzian zrobiony z gotowego zestawu dostaje zmiany wprowadzone później w zestawie: nowe zadania, nowe i napisane od nowa lekcje, dodatkowe poprawne odpowiedzi. Znikają z niego zadania i lekcje usunięte z zestawu, a zestaw może zmienić nazwę (stara zostaje w `aliases` w `sets/index.json`). Postępy w zadaniach, które zostają, nie przepadają. Aplikacja sprawdza to sama przy każdym otwarciu (nigdy w trakcie lekcji) i od razu wprowadza zmiany, a strona sprawdzianu raz pokazuje, co się zmieniło. Zestaw z `"hidden": true` w indeksie nie jest na liście gotowych, ale poprawia sprawdziany zrobione z jego pliku JSON.
- **Fiszki** (strona sprawdzianu → 🃏 Fiszki): każde zadanie jako fiszka (pytanie z przodu, odpowiedź z tyłu). Stuknij, żeby odwrócić, potem „Umiem” albo „Jeszcze raz” (albo przesuń kartę palcem w prawo/lewo, na komputerze spacja i strzałki). Nieznane wracają w kolejnej rundzie, aż umiesz wszystkie. Można wybrać zagadnienie, tylko te do powtórki albo tryb odwrotny (odpowiedź → pytanie).
- **Drukowanie fiszek** (🖨️ Drukuj fiszki): arkusze A4 do wycięcia, dwustronnie (odpowiedzi odbite lustrzanie, żeby trafiły na tył swojego pytania) albo jednostronnie do złożenia na pół.
- **Lekcje:** do każdego zagadnienia krótka teoria (wyjaśnienie, „Zapamiętaj”, przykład), pokazywana przed pierwszym nowym zadaniem z tego zagadnienia i na początku ćwiczenia wybranego zagadnienia.
  Do starszych zestawów lekcje dopisuje osobne polecenie dla czatu, a „Więcej zadań” prosi czat o nowe pytania, inne niż te, które już są.
- Planer powtórek pod datę sprawdzianu i ocenę, dzielący dzienny limit czasu między przedmioty według priorytetu.
- Przewidywana ocena „bez dalszej nauki” i „jeśli zrobisz plan”, krzywa zapominania i ścieżka zagadnień (lekcja z jednego zagadnienia).
- **Dziennik nauki:** każda lekcja zapisuje się z datą, godziną, wynikiem i zagadnieniami.
  Przy każdym zagadnieniu widać, kiedy było pierwszy raz, kiedy ostatnio i kiedy wróci na powtórkę.
- **Przypomnienia:** wpis do Kalendarza Google (powtarzający się w dni nauki) albo plik `.ics` z osobnym wydarzeniem na każdy dzień (tematy do powtórki, alarm, sprawdziany z alarmem dzień wcześniej).
  Do tego powiadomienia z aplikacji: service worker sprawdza o ustawionej godzinie, czy plan na dziś jest zrobiony (Android z zainstalowaną aplikacją; zamkniętą aplikację budzi system, więc kalendarz jest pewniejszy).
- XP, poziomy, seria dni i kalendarz aktywności.
- **Edycja zadań:** poprawianie każdego zadania (pytanie, odpowiedzi, wyjaśnienie, zagadnienie, trudność), pisanie własnych i łączenie zagadnień.
  Gdy zmienia się poprawna odpowiedź, postęp tego zadania zaczyna się od nowa.
- Udostępnianie zestawu linkiem: zadania są zakodowane w adresie.
- Długą odpowiedź czatu trudno skopiować na telefonie, więc polecenie prosi o krótkie bloki (lekcje po 4, zadania po 12). Każdy wklejony blok wczytuje się od razu, a powtórzony nie dubluje zadań. Można też wczytać odpowiedź z pliku, a na Androidzie (zainstalowana aplikacja) udostępnić plik z menedżera plików: Udostępnij → Inkready. To działa nawet wtedy, gdy Android zamyka aplikację przy otwartym oknie wyboru plików.
- Gotowe zestawy z folderu `sets/` (wpisane do `sets/index.json`) są do wybrania w aplikacji: Dodaj sprawdzian → „Albo weź gotowy zestaw”. Otwiera je też krótki link `…/Szostka/#z=<nazwa-pliku-bez-.json>`, np. `#z=chemia-atom`.
- **Synchronizacja komputer ↔ telefon** (Ustawienia → Synchronizacja): na tej samej bazie Firebase co klasa. Jedno urządzenie ją włącza i daje link, drugie go otwiera. Dane łączą się trójstronnie (merge.js): zadania przećwiczone na obu urządzeniach, testy dodane i usunięte na każdym z nich, a liczniki dnia się sumują. Synchronizacja dzieje się sama przy otwarciu aplikacji, po powrocie do niej i po lekcji, nigdy w trakcie lekcji ani gry. Dane leżą pod tajnym kluczem z linku (`sync/<klucz>`). Po aktualizacji trzeba opublikować nowe reguły z `firebase/database.rules.json`.
- **Profil** (Postępy → Edytuj profil): imię, 40 awatarów, kolor tła, ramka zdobywana poziomem albo serią (srebrna, złota, ognista, tęczowa, kosmiczna) i motto do 40 znaków. Znajomi widzą je w lidze, a wygląd jedzie z synchronizacją.
- **Liga znajomych** (zakładka Liga → Znajomi): każdy ma kod znajomego (8 znaków) i link z nim; dodanie kodu robi z dwóch osób znajomych w obie strony. Co tydzień ty i twoi znajomi ścigacie się w XP. W niedzielę o północy górna trzecia część awansuje o ligę (Brązowa, Srebrna, Złota, Diamentowa, Mistrzowska), dolna trzecia część i każdy bez XP spada. Wynik tygodnia pokazuje się raz. Liga działa na bazie Firebase klasy albo synchronizacji (albo na nowej). Komputer i telefon połączone synchronizacją są w lidze jednym graczem: liga ma własne logowanie, które jedzie z synchronizacją, a każdy zapis zaczyna się od tego, co jest na serwerze. Jeśli oba urządzenia dołączyły osobno, zostaje liga dołączona wcześniej, a znajomi drugiej przechodzą do niej. Przyciski „Kopiuj reguły bazy” są w Synchronizacji, w Lidze → Więcej i (dla założyciela) w Klasie → Więcej. Po aktualizacji trzeba opublikować nowe reguły z `firebase/database.rules.json`.
- **Klasa** (zakładka Liga → Klasa): tygodniowa liga klasowa i wysyłanie zestawów do całej klasy. Gra cała klasa naraz: XP z tygodnia, strefa awansu (górna trzecia część) i spadku (dolna trzecia część i każdy bez XP), pięć lig od Brązowej do Mistrzowskiej, wynik tygodnia pokazany raz. Kartka „Twoje miejsce” mówi, ile brakuje do strefy awansu. Liga znajomych działa tak samo, ale przy kilku osobach jest mniej emocji, więc klasa jest lepsza. Po aktualizacji założyciel klasy musi opublikować nowe reguły bazy (Więcej → Kopiuj reguły bazy); do tego czasu awanse i spadki czekają, a reszta działa.

## Klasa: jak to działa bez serwera

Dane klasy trzyma darmowa baza Firebase Realtime Database (Google), z którą aplikacja rozmawia bezpośrednio przez REST, bez żadnego SDK.
Adres bazy jest zaszyty w linku zaproszenia, więc bazę zakłada **jedna osoba**, a reszta tylko klika link.

Zakładanie bazy (ok. 5 minut, bez karty płatniczej; plan Spark nie ma rozliczeń, więc nic nie może naliczyć opłaty):

1. https://console.firebase.google.com → „Utwórz projekt” (Analytics można wyłączyć).
2. Kompilacja → Authentication → Rozpocznij → Metoda logowania → włącz **Anonimowe**.
3. Kompilacja → Realtime Database → Utwórz bazę danych → lokalizacja Europa → tryb **zablokowany**.
4. Karta „Reguły”: wklej zawartość `firebase/database.rules.json` (albo w aplikacji: Klasa → Załóż klasę → „Kopiuj reguły”) i opublikuj.
5. Ustawienia projektu → „Klucz internetowego interfejsu API” (zaczyna się od `AIza`).
6. W Inkready: Klasa → Załóż klasę → adres bazy z karty „Dane” + klucz API + nazwa klasy → wyślij link zaproszenia na grupę.

Opcjonalnie: w Google Cloud Console → Dane logowania ogranicz klucz API do strony `https://<login>.github.io/*`.

## Bezpieczeństwo klasy

Każdy telefon loguje się do Firebase anonimowo i dostaje własny, niepodrabialny identyfikator.
Reguły bazy (`firebase/database.rules.json`) sprawdzają każdy zapis po stronie Google, więc zmieniony kod aplikacji niczego nie obejdzie:

- Nikt nie zmieni ani nie usunie cudzego wyniku, imienia ani zestawu. Nie da się też przejąć ani skasować klasy.
- Bez kodu klasy (6 znaków, tylko w linku) nie da się niczego czytać. Listy wszystkich klas nie da się pobrać.
- XP może tylko rosnąć: przy dołączeniu najwyżej 60, potem najwyżej o tyle, ile sekund minęło od ostatniego zapisu (+60), maks. 3000 na raz i 7000 tygodniowo.
  Czas mierzy serwer, więc przestawienie zegara w telefonie nic nie daje.
- Dane członka mają sztywny format (imię do 24 znaków, bez dodatkowych pól). Wszystko z bazy jest wyświetlane jako tekst, więc nie da się wstrzyknąć HTML ani skryptu.
- Zestaw można wysłać raz na minutę, do 200 kB, i tylko pod własnym imieniem. Aplikacja odrzuca zestawy, które po rozpakowaniu mają ponad 2 MB albo ponad 500 zadań.
- Założyciel (👑) może usunąć dowolny zestaw i usunąć oraz zablokować osobę z ligi klasowej (⛔). Zablokowany nie wróci, nawet po ponownym dołączeniu.

Czego się nie da zablokować bez serwera: uparty oszust może sztucznie nabijać XP, ale tylko w tempie limitów wyżej, czyli mniej więcej tyle, ile bardzo pilny uczeń.
Na to jest przycisk ⛔.

Znajomi (`codes`, `players`, `friends` w regułach):

- Kod znajomego należy do jednej osoby; nie da się go przejąć ani pobrać listy kodów.
- Wynik gracza czyta tylko on sam i jego znajomi. Znajomym zostaje się wyłącznie przez podanie czyjegoś kodu, a usunąć znajomość może każda ze stron.
- XP ma te same limity co w klasie; liga może się zmienić najwyżej o jeden poziom i tylko na przełomie tygodnia, a wynik zeszłego tygodnia jest kopią ostatniego wyniku z tamtego tygodnia.

Testy ataków (`tests/security.test.mjs`) uruchamiają ponad 90 prób włamania na emulatorze Firebase z prawdziwymi regułami.

## Jak planuje naukę

- Każde zadanie ma model pamięci: stabilność `S` w dniach, a szansa przypomnienia po `t` dniach wynosi `R = 0.9^(t/S)`.
  Powtórki zwiększają `S`, mocniej, gdy wypadają blisko zapomnienia. Błąd zmniejsza `S`.
- Odstępy są przycięte do daty sprawdzianu, a ostatnia powtórka wypada dzień przed nim.
  Nowy materiał uczeń poznaje w pierwszych ~60% czasu. Docelowa ocena ustala wymagany poziom pamięci i zakres materiału.
- Planer symuluje kolejne dni do sprawdzianu, dzieli limit czasu między przedmioty i ostrzega, gdy czasu nie wystarczy.
- Trafienie w prawda/fałsz albo w zadaniu z wyborem liczy się tylko w tej części, której nie dało się zgadnąć (prawda/fałsz w połowie, wybór z 4 odpowiedzi w ¾), więc takie zadania wracają częściej niż te z wpisywaną odpowiedzią.
- Nowe zadania przychodzą zagadnienie po zagadnieniu, w kolejności z zestawu, a w obrębie zagadnienia od łatwych do trudnych (definicje na początek).
- Dwa różne błędy w jednym zagadnieniu podczas lekcji przywracają jego krótką lekcję przed kolejnym zadaniem.
- **Przeskocz testem:** zagadnienie, które uczeń już zna, zalicza krótkim testem (do 5 zadań bez fiszek, najpierw te, których nie da się zgadnąć, bez podpowiedzi i powtórek). Od 80% dobrych zadania z zagadnienia nie są już uczone od zera, tylko wracają szybko jako powtórki, a plan bierze kolejne tematy. Niezaliczony albo przerwany test niczego nie zmienia.
- Aplikacja uczy się tempa pamięci ucznia: po każdej powtórce (z przerwą co najmniej 2 h) porównuje przewidywaną szansę przypomnienia z wynikiem i lekko rozciąga albo skraca wszystkie odstępy (od ×0,5 do ×2). Wynik widać w „Postępach”.

## Uruchomienie i testy

```sh
python3 -m http.server 8000      # potem http://localhost:8000
tests/run.sh                     # testy ataków + E2E (Playwright + emulator Firebase, potrzebna Java)
```

Publikacja: GitHub Pages (Settings → Pages → Deploy from branch → `main` / root), adres `https://jandev-pl.github.io/szostka/`.
Działa też na każdym innym hostingu plików statycznych.

Dane z wcześniejszej nazwy aplikacji (Kujon) przenoszą się same przy pierwszym uruchomieniu.

Czcionka Nunito: SIL Open Font License (`fonts/OFL.txt`).

## Zastrzeżenie

Inkready jest udostępniane „tak jak jest”, bez żadnych gwarancji. Autor nie bierze odpowiedzialności za działanie aplikacji, poprawność treści i zadań (także tych wygenerowanych przez czat AI), wyniki w nauce ani za dane zapisane w aplikacji lub w bazie Firebase. Korzystasz na własną odpowiedzialność.
