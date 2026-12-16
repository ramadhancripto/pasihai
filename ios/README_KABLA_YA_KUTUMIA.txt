PASIHAI — KIFURUSHI CHA MAREKEBISHO (CHANGES-ONLY)

Msingi: HEAD 5f96e2517c1c0edb5b92e3a89d5b54fdaf279a19
Yaliyomo: nakala za sasa za faili zote zilizobadilishwa/zisizofuatiliwa (82 njia: 37 tracked changes + 45 untracked files), pamoja na manifest na patch ya tracked changes. Hiki SI full repository.

KUTUMIA KWA USALAMA
1. Hifadhi nakala ya checkout yako kwanza; usitumie git reset, git clean, au force operations.
2. Kwa checkout ya msingi huu (HEAD iliyo hapo juu), fungua ZIP na nakili yaliyomo ndani ya folda ya PasiHai/ juu ya root ya repository, ukihifadhi muundo wa mafolda. Hii huweka nakala za faili zilizorekebishwa na kuongeza faili mpya.
3. PACKAGE_METADATA/tracked-working-tree.patch ni kwa review/recovery ya mabadiliko ya tracked. Usii-apply juu ya files ambazo tayari umenakili kutoka PasiHai/; chagua njia moja ili kuepuka kurudia patch.
4. Tumia PACKAGE_METADATA/changed-files-inventory.json na CHANGED_FILES.txt kukagua kila njia. Kifurushi hakijumuishi node_modules, dist, .env.local au credentials.
5. Baada ya kuunganisha, kagua git status na ufanye validation ya local kabla ya commit.

Hakuna credential ya staging/production iliyokusudiwa kujumuishwa. Hakuna hosted/production validation inayodaiwa na kifurushi hiki.
