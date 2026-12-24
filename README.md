# Przejazdy w Krakowie · Półłanki i Drożdżownia

**[Półłanki](https://lucash99.github.io/przejazd/#pollanki)** · **[Drożdżownia](https://lucash99.github.io/przejazd/#drozdzownia)** · [Status aktualizacji rozkładu](https://github.com/lucash99/przejazd/actions/workflows/pages.yml)

Aplikacja pomaga zaplanować wyjazd tak, żeby dotrzeć do torów w przerwie między pociągami pasażerskimi. Obejmuje ul. Półłanki i przejazd na ul. Wojciecha Lipowskiego przy przystanku Kraków Bieżanów Drożdżownia. Działa na GitHub Pages bez własnego serwera i bez kluczy API.

**Na Półłankach prognoza dotyczy przede wszystkim linii 91, przy Drożdżowni linii 109.** Nie ma pomiaru stanu rogatek ani informacji o wszystkich pociągach towarowych i manewrach. Nawet w spokojniejszym przedziale można trafić na zamknięty przejazd lub korek. Sprawdź prognozę przed podróżą. Na miejscu kieruj się oznakowaniem, sygnalizacją, poleceniami obsługi i rzeczywistą sytuacją na torach. [Zasady bezpieczeństwa na przejeździe](https://bezpieczny-przejazd.pl/aktualnosci/detail/jak-zachowac-sie-na-przejezdzie-z-rogatkami-1/).

## Publikacja własnej kopii na GitHubie

1. [Utwórz puste repozytorium](https://github.com/new), np. `przejazd`. Na darmowym koncie wybierz **Public**. Pozostaw wyłączone tworzenie README, licencji i pliku .gitignore.
2. W Terminalu otwórz folder projektu z tym plikiem. Jeśli korzystasz z ZIP, najpierw go rozpakuj. Polecenia poniżej zakładają, że repozytorium nazywa się `przejazd`. Zastąp `TWOJ_LOGIN` nazwą konta.

   ```sh
   git init -b main
   git add .github .gitignore README.md web scripts tests
   git commit -m "Planer przejazdu przez Półłanki"
   git remote add origin https://github.com/TWOJ_LOGIN/przejazd.git
   git push -u origin main
   ```

3. Na GitHubie otwórz **Settings → Pages → Build and deployment → Source** i wybierz **GitHub Actions**. [Instrukcja GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
4. Na karcie **Actions** wybierz **Półłanki – GitHub Pages**. Jeśli pierwsze uruchomienie nie powiodło się przed włączeniem Pages, wybierz **Run workflow → main → Run workflow**. Po zakończeniu zadania `deploy` otwórz adres podany w jego podsumowaniu. Zwykle jest to `https://TWOJ_LOGIN.github.io/przejazd/`.

Ważny jest ukryty katalog [`.github/workflows`](.github/workflows/pages.yml). Zawiera harmonogram i procedurę publikacji. Samo przesłanie katalogu `web` da aplikację z jedną, wygasającą kopią rozkładu.

## Na iPhonie

1. Otwórz opublikowany adres w Safari. Wybierz **Udostępnij → Do ekranu głównego**. Jeśli widzisz przełącznik **Otwórz jako aplikację www**, włącz go. Stuknij **Dodaj**. [Instrukcja Apple](https://support.apple.com/pl-pl/guide/iphone/iph42ab2f3a7/ios).
2. Przy pierwszym uruchomieniu z ikony miej dostęp do internetu. Wybierz **Półłanki** lub **Drożdżownię**. Ustaw **Dojazd do torów** do przejazdu nr 1 w wybranym miejscu. Dotknij liczby, aby wpisać czas, albo użyj przycisków − i +. Domyślne 5 minut to wartość do zmiany. Telefon zapamiętuje ostatni wybór i osobny czas dojazdu dla każdego miejsca.
3. **Najwcześniej** pozwala wybrać dzień i godzinę. **Wróć do teraz** włącza bieżącą prognozę. Zawsze obowiązuje czas w Krakowie.
4. Na górze jest sugerowany wyjazd. Oś czasu zaczyna się teraz lub o wybranej godzinie. Ciemna kreska wskazuje szacowaną godzinę dotarcia do torów. Rozwiń **Godziny wyjazdu**, żeby porównać przerwy w wybranym okresie. Przycisk **Rozkład** pokazuje cały dzień.
5. Status **Aktualizacje 2/5** oznacza, że w okresie od wybranej godziny do końca prognozy dwa z pięciu pociągów mają aktualizacje godzin na sąsiednich stacjach. Pozostałe trzy są liczone z rozkładu. Aktualizacja może potwierdzać punktualność. Kolor pomarańczowy sygnalizuje dane starsze niż 90 sekund. Po 5 minutach korekta wygasa. Po pierwszym udanym zapisaniu aplikacji w pamięci przeglądarki można korzystać offline z ważnej kopii rozkładu.

## Trzy przejazdy od strony Bieżanowa

| Nr | Miejsce | Co można przewidzieć |
| --- | --- | --- |
| 1 | [Linia 91, 091 008 939](https://www.openstreetmap.org/node/1527922204), ze szlabanami | Przejazdy pociągów pasażerskich w rozkładzie, także dalekobieżnych bez postoju w Bieżanowie |
| 2 | [Linia 100, 100 018 036](https://www.openstreetmap.org/node/1419617454), ze szlabanami | Brak prognozy ruchu towarowego |
| 3 | [Bocznica PKP Intercity](https://www.openstreetmap.org/node/1686583217), bez szlabanów | Brak prognozy manewrów |

[Mapa okolicy w Google Maps](https://www.google.com/maps/@50.0206227,20.0388154,659m/data=!3m1!1e3!5m1!1e1) pozwala dodatkowo sprawdzić sytuację na drodze. Aplikacja nie mierzy ruchu drogowego.

## Kraków Bieżanów Drożdżownia

[Przejazd 109 001 488 na ul. Wojciecha Lipowskiego](https://www.openstreetmap.org/node/611016177) leży przy północnym końcu peronu [Kraków Bieżanów Drożdżownia](https://kolejemalopolskie.com.pl/pl/rozklad-jazdy-kml/krakow-biezanow-drozdzownia). W kierunku Wieliczki pociąg przecina ulicę przed zatrzymaniem, w stronę Krakowa po odjeździe. Generator liczy czas na odcinku między Bieżanowem a Drożdżownią z uwzględnieniem tego kierunku.

## Mapy pociągów na obu przejazdach

Gdy strona jest widoczna, aplikacja sprawdza [pozycje pojazdów w ODT](https://odt.org.pl/pl/data/feeds/37) co 30 sekund. W trybie „Teraz” pokazuje położenie z chwili pomiaru, jego czas i przybliżony dystans wzdłuż torów. Dane bywają opóźnione o kilka minut, część kursów nie ma odczytu. Źródło przekazuje współrzędne pojazdu bez informacji o metodzie pomiaru.

Na Półłankach mapa dotyczy przejazdu nr 1 na linii 91. Generator zachowuje do 75 km trasy po obu stronach ulicy. Pod mapą można rozwinąć **Schemat trzech przejazdów**. Przy Drożdżowni mapa obejmuje trasę SKA1 i przejazd na ul. Lipowskiego.

Niebieskie ikony wskazują pomiary z ostatnich 90 sekund, pomarańczowe starsze, a zielony szlaban oznacza lokalizację przejazdu. Trójkąt przy ikonie pokazuje kierunek kursu wzdłuż trasy GTFS. Gdy znaczniki się nakładają, cienka kreska łączy przesuniętą ikonę z kropką w miejscu pomiaru.

- Dotknij ikony pociągu lub jego wiersza na liście, by przybliżyć ostatni pomiar. Pod mapą zobaczysz numer, kierunek, odległość i czas pomiaru oraz link do Google Maps. Widok podąża za kolejnymi pomiarami do ręcznego przesunięcia lub zmiany skali.
- **Wszystkie** pokazuje wszystkie widoczne odczyty wraz z przejazdem. **Przejazd** przybliża okolicę szlabanów. **Powiększ** otwiera większą mapę.
- Po wygaśnięciu odczytów widoczna pozostaje trasa bez ikon pociągów. Przy planowaniu na później i w trybie offline aplikacja pokazuje lokalny schemat okolicy.

Aplikacja sprawdza identyfikator kursu, datę, czas z pojazdu i odległość od trasy. Odrzuca odczyty starsze niż 5 minut lub odległe o co najmniej 100 m od trasy. Pomiar między 1250 m przed a 100 m za przejazdem może dodać do prognozy przedział możliwego postoju na 3 minuty od pomiaru, z zaokrągleniem do pełnych minut. To umowny zapas. Pozycja pociągu nigdy nie skraca przedziału wyznaczonego z rozkładu i dostępnych opóźnień.

## Jak powstaje prognoza

- Generator porównuje geometrię tras GTFS z położeniem czterech przejazdów. Do rozkładu trafiają kursy kolejowe przechodzące w odległości do 22 m od środka przejazdu. Uwzględnia kalendarz kursowania, w tym godziny powyżej 24. Kursy w stronę Wieliczki omijające Półłanki są uwzględniane tylko przy Drożdżowni. Autobusy zastępcze są pomijane.
- Aplikacja przybliża godzinę przejazdu, dzieląc czas od odjazdu z poprzedniej stacji do przyjazdu na następną proporcjonalnie do odległości po torach. W razie dostępności podmienia godziny na prognozy GTFS-RT. Łączy kursy po identyfikatorze, dacie rozpoczęcia i numerach kolejnych postojów. Pomija kursy oznaczone jako odwołane w aktualnym komunikacie.
- Czas zaokrągla do minuty. Przyjmuje umowny przedział możliwego postoju od 3 minut przed do 2 minut po pociągu. Dla odcinków między postojami trwających ponad 5 minut zwiększa zapas do 4 minut przed i 3 po. Łączy nakładające się przedziały. Są to założenia planera. Nie wynikają z pomiaru rogatek.
- Po doliczeniu dojazdu szuka najbliższej przerwy w wybranym horyzoncie 1 lub 2 godzin. Zostawia do 2 minut na rozładowanie kolejki oraz co najmniej 3 minuty do końca przerwy. Odejmując dojazd, wyznacza godzinę wyjazdu. Parametry można zmienić w [web/planner.js](web/planner.js).

## Aktualizacje

[GitHub Actions](.github/workflows/pages.yml) pobiera i sprawdza aktualny rozkład po każdym wysłaniu zmian do `main`, po ręcznym uruchomieniu oraz codziennie o 03:37 i 11:37 UTC. Publikuje wyłącznie zawartość katalogu `web`. Kopia w repozytorium pozostaje bez zmian. Jeśli dane wyglądają na niepełne, publikacja zostaje zatrzymana i pozostaje poprzednia wersja. Po wygaśnięciu rozkładu aplikacja wstrzymuje rekomendacje.

W publicznym repozytorium po 60 dniach bez aktywności [GitHub może wyłączyć harmonogram](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule). Wtedy wybierz **Actions → Półłanki – GitHub Pages → Enable workflow**, a potem **Run workflow**. Datę danych sprawdzisz pod przyciskiem ⓘ w aplikacji.

Gdy strona jest widoczna, pobiera aktualizacje godzin kursów co 60 sekund. Wiek aktualizacji liczy od czasu komunikatu o kursie lub pliku ODT, zależnie od tego, który jest starszy. Na mapie liczy się czas pomiaru z pojazdu. Dane starsze niż 5 minut wygasają. Odświeżanie ręczne uruchamia przycisk ze strzałką. Aplikacja nie pobiera lokalizacji telefonu, nie wymaga konta i nie przesyła ustawionego czasu dojazdu. Żądania o pliki trafiają do hostingu i serwisu ODT. Mapy pobierają podkład bezpośrednio z OpenStreetMap. Aplikacja nie pobiera kafelków do pracy offline.

## Źródła

- [PKP Polskie Linie Kolejowe S.A.](https://www.plk-sa.pl/klienci-i-kontrahenci/api-otwarte-dane) udostępniają rozkład i dane o realizacji przewozów pasażerskich. [Polish Trains GTFS, Mikołaj Kuranowski](https://mkuran.pl/gtfs/) zawiera także dane Kolei Mazowieckich – KM sp. z o.o. Daty wytworzenia i pobrania zestawu są w `web/timetable.js` i w widoku „Jak to działa?”. Dane zostały przefiltrowane i przeliczone na osobne prognozy dla obu lokalizacji.
- [Otwarte Dane Transportowe](https://odt.org.pl/pl/data/feeds/37) udostępniają aktualizacje kursów i pozycje pojazdów GTFS-RT dla tego rozkładu. Komunikaty mogą pojawiać się z opóźnieniem.
- Schemat i współrzędne przejazdów powstały na podstawie danych [© autorzy OpenStreetMap, ODbL](https://www.openstreetmap.org/copyright). Ilustracja Krakowa wygenerowana za pomocą AI jest dekoracyjna.
- Interaktywna mapa korzysta z [Leaflet 1.9.4](https://leafletjs.com/) na [licencji BSD-2-Clause](web/leaflet/LICENSE). Podkład © [autorzy OpenStreetMap](https://www.openstreetmap.org/copyright).
- [DM Sans](https://fontsource.org/fonts/dm-sans) jest dostępny na [licencji SIL OFL](web/OFL.txt).

## Uruchomienie lokalne

Podgląd można otworzyć bezpośrednio z [web/index.html](web/index.html). Pełny test instalacji i działania offline wymaga hosta lokalnego albo HTTPS. Na komputerze z Pythonem 3.9 lub nowszym uruchom poniższe polecenie i przejdź do [lokalnego podglądu](http://127.0.0.1:8216/).

```sh
python3 -m http.server 8216 --directory web --bind 127.0.0.1
```

Do odświeżenia danych lokalnie i uruchomienia testów potrzebne są Python 3.9+ z bazą stref czasowych oraz Node.js 20+. Nie trzeba instalować pakietów.

```sh
python3 scripts/timetable.py
python3 -m unittest discover -s tests
node --test tests/*.test.js
```
