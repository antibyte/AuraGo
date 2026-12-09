/* config.h for the emscripten build of libsidplayfp 3.1.2 (reSIDfp only), hand-written replacement for configure output */
#ifndef AURAGO_SID_CONFIG_H
#define AURAGO_SID_CONFIG_H

#define PACKAGE "libsidplayfp"
#define PACKAGE_NAME "libsidplayfp"
#define PACKAGE_TARNAME "libsidplayfp"
#define PACKAGE_VERSION "3.1.2"
#define PACKAGE_STRING "libsidplayfp 3.1.2"
#define PACKAGE_BUGREPORT ""
#define PACKAGE_URL "https://github.com/libsidplayfp/libsidplayfp/"
#define VERSION "3.1.2"

#define HAVE_CXX17 1
#define HAVE_RESIDFP 1

#define HAVE_INT8_T 1
#define HAVE_INT16_T 1
#define HAVE_INT32_T 1
#define HAVE_UINT8_T 1
#define HAVE_UINT16_T 1
#define HAVE_UINT32_T 1
#define HAVE_INTTYPES_H 1
#define HAVE_STDINT_H 1
#define HAVE_STDIO_H 1
#define HAVE_STDLIB_H 1
#define HAVE_STRING_H 1
#define HAVE_STRINGS_H 1
#define HAVE_STRCASECMP 1
#define HAVE_STRNCASECMP 1
#define HAVE_SYS_STAT_H 1
#define HAVE_SYS_TYPES_H 1
#define HAVE_UNISTD_H 1
#define SIZEOF_SHORT 2
#define SIZEOF_INT 4
#define STDC_HEADERS 1
#define SHLIBEXT ".wasm"
/* WORDS_BIGENDIAN: not defined (wasm is little-endian) */

#endif
