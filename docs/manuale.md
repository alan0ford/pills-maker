# Pills Maker — manuale d'uso

*English: [manual.md](manual.md)*

Pills Maker crea quadranti (watchface) per **Xiaomi Smart Band 10 e 11** e li
compila nel file `.bin` che la band installa. Leggi prima le
[avvertenze](#avvertenze).

## 1. Avvio

- Serve **Python 3.7 o più recente** (su Windows, all'installazione spunta
  *Add python.exe to PATH*). Nient'altro.
- Doppio clic su `Pills_Maker.bat` (Linux/macOS: `sh pills_maker.sh`). Si apre
  una finestra del server e l'editor nel browser (http://127.0.0.1:8770/).
- Per chiudere: chiudi la finestra del server. Più schede = più quadranti
  aperti insieme.
- Lingua: tendina in basso a destra.

## 2. Il progetto

Un progetto è una cartella:

```
MioQuadrante/
  project.json        il quadrante (lo scrive l'editor)
  images/
    sfondo.png        immagine singola
    cifre_ore/        una LISTA = una sottocartella di PNG
      0.png … 9.png
```

Regole delle liste:
- **ordine dei nomi**: maiuscole = minuscole, numeri per valore
  (`2.png` prima di `10.png`);
- **tutte le immagini della stessa misura** (nel .bin una lista ha una sola
  misura): usa bordi trasparenti;
- al massimo 255 immagini;
- **cifre**: 0-9, poi il meno (11ª, serve per le temperature), poi la virgola
  (12ª, solo per la distanza). Nomi sicuri: `0…9`, `minus`, `point`.

PNG: qualsiasi tipo (anche interlacciato o a 16 bit). Lo schermo è 212×520
con le estremità arrotondate.

## 3. L'editor

- **In alto**: Apri, Nuovo, File .bin…, Salva, Compila, Cartella; annulla e
  ripeti; le facce (stili e AOD); zoom, reticolo, bordi schermo, guide, ora
  vera; all'estremità destra **?** apre questo manuale (anche senza rete).
- **A sinistra**: *Elementi* (in cima all'elenco = disegnato sopra) e
  *Immagini* del progetto. Trascina un PNG dal disco sulle Immagini per
  aggiungerlo, un'immagine o una lista sul quadrante per creare un elemento.
  **Aa** crea cifre e scritte da un file di carattere
  ([§10](#10-cifre-da-un-carattere)); il pulsante accanto crea il contorno
  per l'AOD ([§5](#5-stili-aod-complicazioni)).
- **Al centro**: il quadrante. Trascina gli elementi (calamite sui bordi;
  Alt = libero). Frecce: un passo; Shift 1 px; Ctrl 10 px.
- **A destra**: le proprietà dell'elemento scelto; senza selezione, il
  quadrante (stili, complicazioni, **Controlli**).
- **In basso**: Messaggi, Valori di prova (cursori dei dati), vivo, archi
  interi, "sopra il quadrante" (puntino delle notifiche, luna del non
  disturbare).
- Tasti: Ctrl+S salva, Ctrl+Z/Y, Ctrl+C/X/V (anche fra quadranti diversi,
  le immagini vengono copiate), Ctrl+D duplica, Canc, Ctrl+A, F5 rilegge le
  immagini dal disco, Ctrl+F5 riapre il progetto, Esc.

## 4. Gli elementi

| Elemento | Cosa fa | Da sapere |
|---|---|---|
| Immagine | un PNG fermo | con la tendina *Apre* diventa una zona di tocco |
| Cifre | un dato in cifre | X,Y = punto di allineamento; *Cifre* deve bastare per il dato; angolo con la rotella; *0-9 da prefisso…*, *copia speculare*, *metti in fila*; con *Font della band* le scrive la band col suo carattere ([§11](#11-font-della-band)) |
| Lista immagini | un'immagine scelta dal valore | *Dal valore*: per ogni immagine il valore da cui vale (*Dai nomi dei file*: `07.png` → 7) |
| Lancetta | gira col dato | centro di rotazione, inizio e fine scala (valore, angolo; 0° = ore 12, orario): la rotazione del PNG la fa il compilatore; un giro vale al massimo 255 |
| Arco, Barra | riempimento col dato | min/max ≤ 255, oppure *Estremi dai dati* (serve l'indicatore); il fondo va **prima** dell'arco |
| Animazione | una lista in sequenza | ms per fotogramma, ripetizioni (0 = sempre) |
| Zona di tocco | apre un'app | non nell'AOD, non nelle complicazioni |
| Riga | mette in fila cifre e immagini (data, temperatura…) | app al tocco solo `0x5…`; *Spazio prima* su un pezzo: px vuoti prima di lui; le cifre nella riga sono sempre allineate a sinistra |
| Complicazione | riquadro che l'utente sceglie dall'ingranaggio | vedi sotto |
| Grafico passi/cardio | istogramma disegnato dalla band | uno per faccia |

**Distanza con la virgola**: 12 immagini nella lista e *Cifre* ≥ 20 (es. 30).

## 5. Stili, AOD, complicazioni

- **Stile** = un quadrante intero scelto dall'ingranaggio (*+ stile*).
- **AOD** = lo schermo sempre acceso: **mai vuoto** (almeno ore e minuti),
  niente tocchi. Con l'AOD vuoto il compilatore si ferma.
  - **Contorno per l'AOD**: scegli una lista nelle *Immagini* e premi il
    pulsante accanto ad **Aa**. Crea `<nome>_aod` con le stesse forme e solo
    il bordo acceso (spessore a scelta): stessa misura e stessa posizione,
    quindi nell'AOD basta usare la lista nuova alle stesse X,Y. Servono PNG
    con lo sfondo trasparente. Con cifre fatte di puntini staccati svuota
    ogni puntino, non la cifra intera.
  - **Complicazione nell'AOD**: nell'AOD, *+ Complicazione A (dal quadrante)*
    ripete quella complicazione, e la band mostra nell'AOD la scelta fatta
    dall'ingranaggio (es. la lingua del giorno). Nell'AOD si cambiano solo
    immagini e posizioni; nomi, ordine e numero delle scelte seguono il
    quadrante. Provato sulla Band 11, non ancora sulla Band 10; per ora non
    con gli stili.
- **Complicazione**: un angolo (la sua Posizione) e più scelte. Doppio clic
  sul riquadro o *modifica* per entrare in una scelta. Ogni scelta ha nome
  it/en e *Al tocco apre*.
  - Nessun elemento può partire sopra o a sinistra dell'angolo. Per archi e
    lancette conta il loro X,Y, non il disegno (punto blu/rosso con le guide).
    Il pulsante *Porta l'angolo a x, y* sistema tutto.
  - Anteprime e cornice del menu le crea il salvataggio (*Anteprime al
    salvataggio* attivo).

## 6. Dati e app

Si usano **solo i dati del catalogo** (`pills/catalog/data.json`): un codice
sconosciuto può mandare la band in un ciclo di riavvii, perciò il compilatore
lo rifiuta. Nelle tendine: senza nota = provato al polso; *ufficiale* = visto
nei quadranti Xiaomi; *non provato*. Le app al tocco sono in
`pills/catalog/apps.json`, con lo stesso stato.

## 7. Controlli e compilazione

- I **Controlli** (pannello del quadrante) segnalano immagini mancanti,
  liste di misure diverse, dati non provati, elementi fuori dall'angolo, AOD
  vuoto, cifre insufficienti, riempimenti coperti…
- **Compila** salva e scrive `NomeProgetto.bin` accanto alla cartella. Gli
  errori dicono dove sono (faccia › elemento › pezzo) e cosa fare.
- **Peso**: se il .bin pesa più del più grande quadrante ufficiale (Band 10:
  4008 KB; Band 11: 6864 KB), Compila lo segnala: oltre non sappiamo se la
  band lo installa.
- Pills Maker **non installa** il .bin: per mandarlo alla band usa
  [PillsTransfer](https://github.com/alan0ford/PillsTransfer) e prova sul
  polso.
- Dai a ogni quadrante un **Id** diverso (pannello del quadrante): sembra che
  la band distingua i quadranti dall'Id.

## 8. File .bin…

Di un .bin qualsiasi dice cosa contiene ed **estrae le immagini** (cartella
`<nome>_images`, una sottocartella per faccia, ogni lista già pronta da
copiare in `images/`). Non lo trasforma in un progetto: Pills Maker serve a
fare quadranti propri. Rispetta il lavoro degli altri autori.

Se il .bin contiene **script** (programmi in Lua eseguiti dalla band), un
avviso lo dice, già prima dell'estrazione. Pills Maker non controlla cosa
fanno e non li estrae: installa un quadrante così solo se ti fidi
dell'autore. I quadranti fatti con Pills Maker non contengono mai script.

Riga di comando: `python -m pills info|extract|compile|compare` (`--lang it`).

## 9. Esempio

`examples/sample_pills`: un quadrante completo (cifre, meteo, data in riga,
animazione, distanza con virgola, grafico, complicazione con lancette, zone
di tocco, AOD). Aprilo e compilalo per vedere come è fatto.

## 10. Cifre da un carattere

Il pulsante **Aa** delle *Immagini* apre in una scheda a parte uno strumento
che disegna le cifre con un file di carattere (TTF o OTF) e le salva in
`images/` del progetto aperto; l'editor le mostra subito.

- **Carattere**: *Scegli…* oppure trascina il file sulla pagina; *recenti…*
  li ricorda. Lo strumento mostra la licenza scritta nel file: per un
  quadrante da pubblicare usa caratteri con licenza libera (per esempio SIL
  Open Font License, come quelli di Google Fonts). Nei caratteri variabili
  si scelgono lo stile, il peso e la larghezza.
- **Aspetto**: *Altezza cifre* in px sulla band (la cifra più alta, senza
  contorno e alone; il corpo viene di conseguenza), colore (anche senza
  riempimento, solo contorno), contorno, alone, spaziatura (0 = quella del
  carattere; anche l'elemento Cifre ha la sua), separatore decimale.
- **Cosa creare**:
  - *Cifre*: la lista `images/<nome>/` con `0.png … 9.png`, `minus.png`,
    `point.png` (10, 11 o 12 immagini);
  - *Scritte singole*, separate da virgole (°, %, km, kcal, hPa, :…):
    `images/<nome>_<scritta>.png`, ognuna larga quanto serve, con una
    grandezza in % delle cifre;
  - *Lista di scritte*, per esempio i giorni (*Giorni* la riempie partendo
    dalla domenica, perché per la band 0 = domenica):
    `images/<nome>_<lista>/00.png …`, tutte della stessa misura.

  Tutto quello che crei insieme ha **la stessa altezza e la stessa linea di
  base**: in una riga, o come unità di un elemento Cifre, i pezzi stanno
  allineati. Se le immagini esistono già, *Crea le immagini* chiede se
  sostituirle.
- **Prova nella pillola**: un testo di prova fatto con le immagini create
  (`|` va a capo), a 1×, 2×, 3× o a **grandezza reale**. Per la grandezza
  reale serve una *Taratura…* (una volta per schermo): allunghi una barra
  finché misura 5 cm sul righello. Lo schermo della band è circa
  40,5 × 16,5 mm (1,72", 212×520): sul monitor il dettaglio è minore, la
  grandezza è giusta.
- **Guida alle misure**: scegli a cosa servono le cifre (ore e minuti su una
  o due righe, dati, distanza, scritte). Le note confrontano le misure con le
  cifre dei 37 quadranti ufficiali (ore e minuti mai sotto 23 px; per gli
  altri dati la più piccola è di 10 px, di solito 20-26 px), dicono se le
  cifre ci stanno in 212 px e fino a che altezza, se la prova esce dalla
  pillola, e avvisano di tratti sottili, colori scuri sul nero (contrasto
  WCAG), immagini con più di 256 colori (più pesanti nel .bin) e segni che
  il carattere non ha.

## 11. Font della band

Nell'elemento **Cifre** la spunta **Font della band** fa scrivere il numero
alla band col carattere dei suoi menu (MiSans): niente immagini, e scritte
piccole ma nitide anche dove non c'è spazio, per esempio lungo le curve
della pillola.

- **Carattere**: *misans* (lettere, cifre, simboli) o *misansf* (solo cifre
  e simboli, più sottile: al posto delle lettere la band disegna un
  rettangolino vuoto). Corpo 18 px come le ufficiali della Band 10 (la riga
  di testo è alta 24 px): non si cambia.
- **Colore**, **Testo prima** e **Testo dopo** (es. `%`, ` min`, ` bpm`:
  anche lo spazio conta), **Zeri iniziali** con le *Cifre* (es. `07`).
- **Dritto**: X,Y è l'inizio della riga di testo, in alto (con *centro*, il
  suo centro); la base delle cifre è 18 px più in basso. In una riga il
  testo è sempre dritto e lo mette in fila la riga.
- **Ad arco**: il testo segue un cerchio.
  - *Centro del cerchio* e *Raggio*; *curva in alto* e *curva in basso*
    mettono il centro su quello delle curve della pillola (106, 106 e
    106, 414); *Dal bordo* dice a quanti px dal bordo dello schermo sta
    l'esterno della riga di testo.
  - *Angolo*: 0 = ore 12, positivi in senso orario (ore 3 = 90, ore 6 = 180,
    ore 9 = 270 o −90); il testo può essere *centrato sull'angolo* o
    partire *dall'angolo in poi*. *Ampiezza*: il tratto di arco a
    disposizione, basta che contenga il testo.
  - *Rovesciato*: per la curva in basso; il testo si legge da fuori e va in
    senso antiorario, come nelle ufficiali.
  - X,Y è l'angolo in alto a sinistra del quadrato attorno al cerchio
    esterno del testo: dentro una complicazione è lui che deve stare a
    destra e sotto l'angolo. Trascinando il testo si sposta il cerchio.
  - *Copia speculare*: il cerchio ribaltato, il testo all'angolo opposto
    (per esempio la batteria a destra e i minuti attivi a sinistra).
- **Anteprima**: con MiSans se è installato sul computer (è gratuito, da
  hyperos.mi.com/font), altrimenti con un carattere simile; il disegno vero
  lo fa la band. Le guide mostrano il cerchio e il tratto d'arco.
- Provato al polso sulla Band 10 (9/12/2026); sulla Band 11 non ancora. Per
  ora niente dati coi decimali (distanza, durata del sonno).

## Avvertenze

Pills Maker è un progetto amatoriale, non affiliato
né approvato da Xiaomi. Il formato dei file è stato ricostruito esaminando
quadranti e provando sulla band: può contenere errori.

**Lo usi a tuo rischio.** Un quadrante sbagliato può far riavviare la band di
continuo, renderla inutilizzabile (*brick*) o richiedere un ripristino di
fabbrica, con perdita dei dati. Installare quadranti non ufficiali potrebbe
non essere coperto dalla garanzia. Il software è fornito "così com'è", senza
garanzie di alcun tipo; gli autori non sono responsabili di danni a
dispositivi, dati o altro derivanti dal suo uso (vedi anche la licenza
GPL-3.0, sezioni 15 e 16). Rispetta i diritti d'autore e i marchi: non
pubblicare quadranti con immagini, caratteri o loghi altrui senza permesso.
