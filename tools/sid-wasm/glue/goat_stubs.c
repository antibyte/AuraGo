/* SPDX-License-Identifier: GPL-2.0-only */
/* goat_stubs.c - inert definitions of the GoatTracker UI and sound symbols that gsong.c, gplay.c, gtable.c,
 * ginstr.c and greloc.c expect (probe 5.2 without the link probe). Signatures are copied from gorder.h
 * gpattern.h ginstr.h gtable.h gdisplay.h gconsole.h gfile.h goattrk2.h gsound.h gsid.h.
 * Compiled with -DSD_GOATEXPORT for goatexport.wasm. */
#define GOATTRK2_C /* we define the goattrk2.c globals ourselves: suppresses the extern block in goattrk2.h */
#include "goattrk2.h"

/* ---- bme_io.c needs this (bme_err.h) ---- */
int bme_error = 0;

/* ---- goattrk2.c globals ---- */
int defaultpatternlength = 64;
int followplay = 0;
int exitprogram = 0;
int fileformat = FORMAT_SID;
int zeropageadr = 0xfc;
int playeradr = 0x1000;
unsigned sidmodel = 0;
unsigned multiplier = 1;
unsigned adparam = 0x0f00;
unsigned ntsc = 0;
unsigned sidaddress = 0xd400;
unsigned finevibrato = 1;
unsigned optimizepulse = 1;
unsigned optimizerealtime = 1;
unsigned playerversion = 0;
char loadedsongfilename[MAX_FILENAME];
char songfilename[MAX_FILENAME];
char instrfilename[MAX_FILENAME];
char packedpath[MAX_PATHNAME];
char textbuffer[MAX_PATHNAME];
char *programname = "AuraGo SID Studio";

/* ---- gconsole.c globals ---- */
int key = 0, rawkey = 0;

/* ---- gorder.c globals / function ---- */
int espos[MAX_CHN];
int esend[MAX_CHN];
int eseditpos, esview, escolumn, eschn, esnum, esmarkchn, esmarkstart, esmarkend, enpos;
void songchange(void) {}

/* ---- gpattern.c globals ---- */
int epnum[MAX_CHN];
int eppos, epview, epcolumn, epchn, epoctave, epmarkchn, epmarkstart, epmarkend;

/* ---- UI globals used by the real ginstr.c and gtable.c ---- */
int editmode = 0;         /* goattrk2.c */
int hexnybble = -1;       /* goattrk2.c */
int shiftpressed = 0;     /* gconsole.c */

/* ---- gdisplay.c ---- */
void printmainscreen(void) {}
void resettime(void) {}
void incrementtime(void) {}

/* ---- gconsole.c ---- */
void clearscreen(void) {}
void fliptoscreen(void) {}
void printtext(int x, int y, int color, const char *text) {}
void printtextc(int y, int color, const char *text) {}
void printblankc(int x, int y, int color, int length) {}

/* ---- goattrk2.c ---- */
void waitkeynoupdate(void) {}

/* ---- gfile.c ---- */
int fileselector(char *name, char *path, char *filter, char *title, int filemode) { return 0; }

/* ---- gsound.c / gsid.cpp ---- */
unsigned char sidreg[NUMSIDREGS];
void sound_flush(void) {}
void sound_suspend(void) {}

/* ---- bme_win.c (only referenced from greloc via bme headers) ---- */
int win_quitted = 0;

#ifdef SD_GOATEXPORT
/* greloc.c built with -DGT2RELOC -DSD_GOATEXPORT (patch patches/goattracker-2.77.json) */
char packedsongname[MAX_PATHNAME];
FILE *STDOUT = NULL;
FILE *STDERR = NULL;
#else
/* greloc.c is not part of goat.wasm (licence decision L1); gsong.c and gtable.c still use these tables */
unsigned char pattused[MAX_PATT];
unsigned char instrused[MAX_INSTR];
unsigned char tableused[MAX_TABLES][MAX_TABLELEN+1];
int tableerror = 0;
#endif
