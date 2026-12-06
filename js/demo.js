// A ready-made sample set so a new user can try the app before using a chatbot.

export const DEMO = {
  subject: 'Biologia',
  topic: 'Układ krwionośny (przykład)',
  tasks: [
    { type: 'flashcard', q: 'Z ilu jam składa się serce człowieka?', answer: 'Z czterech: dwóch przedsionków i dwóch komór.', difficulty: 1, concept: 'Budowa serca', explain: 'Na górze przedsionki (przyjmują krew), na dole komory (wypychają ją).' },
    { type: 'choice', q: 'Która część serca wtłacza krew do aorty?', options: ['Prawa komora', 'Lewa komora', 'Prawy przedsionek', 'Lewy przedsionek'], answer: 1, difficulty: 1, concept: 'Budowa serca', explain: 'Lewa komora ma najgrubszą ścianę, bo pompuje krew do całego ciała.' },
    { type: 'cloze', q: 'Zastawka między lewym przedsionkiem a lewą komorą to zastawka ___.', accept: ['dwudzielna', 'mitralna'], difficulty: 2, concept: 'Budowa serca', explain: 'Po lewej dwu-, po prawej trójdzielna. „L” jak „lżej liczyć”: 2 < 3.' },
    { type: 'truefalse', q: 'Zastawki w sercu zapobiegają cofaniu się krwi.', answer: true, difficulty: 1, concept: 'Budowa serca', explain: 'Działają jak drzwi otwierające się tylko w jedną stronę.' },
    { type: 'match', q: 'Połącz składnik krwi z jego funkcją', pairs: [['Erytrocyty', 'Transport tlenu'], ['Leukocyty', 'Obrona organizmu'], ['Trombocyty', 'Krzepnięcie krwi'], ['Osocze', 'Transport składników odżywczych']], difficulty: 1, concept: 'Składniki krwi', explain: 'Erytro- = czerwony, leuko- = biały, trombo- = skrzep.' },
    { type: 'choice', q: 'Jakie białko w erytrocytach wiąże tlen?', options: ['Hemoglobina', 'Fibrynogen', 'Insulina', 'Keratyna'], answer: 0, difficulty: 1, concept: 'Składniki krwi', explain: 'Hemoglobina zawiera żelazo, dlatego krew jest czerwona.' },
    { type: 'truefalse', q: 'Dojrzałe erytrocyty człowieka mają jądro komórkowe.', answer: false, difficulty: 2, concept: 'Składniki krwi', explain: 'Brak jądra zostawia więcej miejsca na hemoglobinę.' },
    { type: 'cloze', q: 'Osocze stanowi około ___ procent objętości krwi.', accept: ['55', '55%'], difficulty: 2, concept: 'Składniki krwi', explain: 'Nieco ponad połowa krwi to płyn, reszta to komórki.' },
    { type: 'flashcard', q: 'Czym różnią się tętnice od żył?', answer: 'Tętnice wyprowadzają krew z serca, żyły doprowadzają ją do serca.', difficulty: 1, concept: 'Naczynia krwionośne', explain: 'Kierunek względem serca, nie rodzaj krwi, decyduje o nazwie.' },
    { type: 'truefalse', q: 'Żyły płucne transportują krew odtlenowaną.', answer: false, difficulty: 2, concept: 'Naczynia krwionośne', explain: 'Żyły płucne niosą krew natlenowaną z płuc do lewego przedsionka.' },
    { type: 'choice', q: 'W których naczyniach zachodzi wymiana gazów i substancji z tkankami?', options: ['W tętnicach', 'W żyłach', 'W naczyniach włosowatych', 'W aorcie'], answer: 2, difficulty: 1, concept: 'Naczynia krwionośne', explain: 'Ich ściany mają grubość jednej warstwy komórek.' },
    { type: 'flashcard', q: 'Po co w żyłach kończyn są zastawki?', answer: 'Zapobiegają cofaniu się krwi, która płynie pod niskim ciśnieniem.', difficulty: 2, concept: 'Naczynia krwionośne', explain: 'Pomagają też mięśnie nóg, które „wyciskają” krew w górę.' },
    { type: 'order', q: 'Ułóż drogę krwi w krwiobiegu małym (płucnym)', sequence: ['Prawa komora', 'Pień płucny', 'Tętnice płucne', 'Naczynia włosowate płuc', 'Żyły płucne', 'Lewy przedsionek'], difficulty: 3, concept: 'Krwiobiegi', explain: 'Krwiobieg mały zaczyna się w prawej komorze i kończy w lewym przedsionku.' },
    { type: 'order', q: 'Ułóż drogę krwi w krwiobiegu dużym', sequence: ['Lewa komora', 'Aorta', 'Tętnice', 'Naczynia włosowate narządów', 'Żyły główne', 'Prawy przedsionek'], difficulty: 3, concept: 'Krwiobiegi', explain: 'Duży obieg zaopatruje całe ciało w tlen.' },
    { type: 'choice', q: 'Która grupa krwi to tzw. uniwersalny dawca?', options: ['AB Rh+', 'A Rh−', '0 Rh−', 'B Rh+'], answer: 2, difficulty: 3, concept: 'Grupy krwi', explain: 'Krwinki 0 Rh− nie mają antygenów A, B ani D.' },
    { type: 'cloze', q: 'Rytm pracy serca nadaje węzeł ___-przedsionkowy.', accept: ['zatokowo', 'zatokowy'], difficulty: 3, concept: 'Praca serca', explain: 'To naturalny rozrusznik serca.' },
    { type: 'truefalse', q: 'Prawidłowe ciśnienie krwi dorosłego to około 120/80 mmHg.', answer: true, difficulty: 2, concept: 'Praca serca', explain: '120 to ciśnienie skurczowe, 80 rozkurczowe.' },
    { type: 'choice', q: 'Czym jest miażdżyca?', options: ['Zapaleniem mięśnia sercowego', 'Odkładaniem się złogów cholesterolu w ścianach tętnic', 'Niedoborem erytrocytów', 'Poszerzeniem żył'], answer: 1, difficulty: 2, concept: 'Choroby', explain: 'Zwężone tętnice gorzej dostarczają krew. Sprzyja temu tłusta dieta i brak ruchu.' },
  ],
};
