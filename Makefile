# Makefile for Linux etc.

.PHONY: all clean time test test-x300-timing test-ubx test-x300tx-matched test-bladetx-matched test-mixed-gps-timing
all: gps-sdr-sim jammergen matchedgen iqmix

rtcm3_inspect: tools/rtcm3_inspect.c
	${CC} ${CFLAGS} tools/rtcm3_inspect.c ${LDFLAGS} -o $@

SHELL=/bin/bash
# Pair the macOS SDK with the selected Xcode/Command Line Tools. An inherited
# SDKROOT can point to a newer SDK that the selected linker cannot read.
# An explicit `make SDKROOT=...` still takes precedence.
ifeq ($(shell uname -s),Darwin)
export SDKROOT := $(shell xcrun --sdk macosx --show-sdk-path)
endif

CC=gcc
CXX=g++
CFLAGS=-O3 -Wall -D_FILE_OFFSET_BITS=64
CXXFLAGS=-O3 -Wall -std=c++17 $(shell pkg-config --cflags uhd)
ifdef USER_MOTION_SIZE
CFLAGS+=-DUSER_MOTION_SIZE=$(USER_MOTION_SIZE)
CXXFLAGS+=-DUSER_MOTION_SIZE=$(USER_MOTION_SIZE)
endif
LDFLAGS=-lm
UHD_LIBS=$(shell pkg-config --libs uhd)
BOOST_LIBDIRS=$(wildcard /opt/homebrew/lib /usr/local/lib)
BOOST_LIBS=$(addprefix -L,$(BOOST_LIBDIRS)) -lboost_program_options -lboost_thread
JAMMER_SOURCE_OBJ=tools/jammer_source.o
GPS_CA_OBJ=tools/gps_ca.o
MATCHED_CODE_SOURCE_OBJ=tools/matched_code_source.o
MATCHED_CODE_PLAN_OBJ=tools/matched_code_plan.o
SHA256_OBJ=tools/sha256.o

gps-sdr-sim: gpssim.o $(GPS_CA_OBJ)
	${CC} $^ ${LDFLAGS} -o $@

$(GPS_CA_OBJ): tools/gps_ca.c tools/gps_ca.h
	${CC} ${CFLAGS} -c tools/gps_ca.c -o $@

$(JAMMER_SOURCE_OBJ): tools/jammer_source.c tools/jammer_source.h
	${CC} ${CFLAGS} -c tools/jammer_source.c -o $@

$(MATCHED_CODE_SOURCE_OBJ): tools/matched_code_source.c tools/matched_code_source.h tools/gps_ca.h
	${CC} ${CFLAGS} -c tools/matched_code_source.c -o $@

$(MATCHED_CODE_PLAN_OBJ): tools/matched_code_plan.c tools/matched_code_plan.h tools/matched_code_source.h
	${CC} ${CFLAGS} -c tools/matched_code_plan.c -o $@

$(SHA256_OBJ): tools/sha256.c tools/sha256.h
	${CC} ${CFLAGS} -c tools/sha256.c -o $@

jammergen: tools/jammergen.c $(JAMMER_SOURCE_OBJ)
	${CC} ${CFLAGS} tools/jammergen.c $(JAMMER_SOURCE_OBJ) ${LDFLAGS} -o $@

matchedgen: tools/matchedgen.c $(MATCHED_CODE_SOURCE_OBJ) $(GPS_CA_OBJ)
	${CC} ${CFLAGS} tools/matchedgen.c $(MATCHED_CODE_SOURCE_OBJ) $(GPS_CA_OBJ) ${LDFLAGS} -o $@

iqmix: tools/iqmix.c
	${CC} ${CFLAGS} $< ${LDFLAGS} -o $@

gpssim.o: .user-motion-size gpssim.h tools/gps_ca.h

# Library object: gpssim without main() for linking into x300tx
gpssim-lib.o: gpssim.c gpssim.h .user-motion-size
	${CC} ${CFLAGS} -DGPS_SDR_SIM_LIB -c gpssim.c -o $@

player/rtcm3_nav.o: player/rtcm3_nav.cpp player/rtcm3_nav.hpp gpssim.h
	${CXX} ${CXXFLAGS} -isystem . -c player/rtcm3_nav.cpp -o $@

player/ubx_receiver.o: player/ubx_receiver.cpp player/ubx_receiver.hpp player/gps_lnav.hpp gpssim.h
	${CXX} ${CXXFLAGS} -pthread -isystem . -c $< -o $@

player/gps_lnav.o: player/gps_lnav.cpp player/gps_lnav.hpp gpssim.h
	${CXX} ${CXXFLAGS} -isystem . -c $< -o $@

x300tx: player/x300tx.cpp player/x300_timing.hpp player/x300_live_time.hpp player/x300_pps_time.hpp player/matched_code_alignment.h player/ubx_receiver.o player/gps_lnav.o gpssim-lib.o $(GPS_CA_OBJ) $(MATCHED_CODE_SOURCE_OBJ) $(MATCHED_CODE_PLAN_OBJ) $(SHA256_OBJ) gpssim.h
	${CXX} ${CXXFLAGS} -pthread -isystem . player/x300tx.cpp player/ubx_receiver.o player/gps_lnav.o gpssim-lib.o $(GPS_CA_OBJ) $(MATCHED_CODE_SOURCE_OBJ) $(MATCHED_CODE_PLAN_OBJ) $(SHA256_OBJ) ${UHD_LIBS} ${LDFLAGS} -o $@

jammertx: player/jammertx.cpp $(JAMMER_SOURCE_OBJ) tools/jammer_source.h
	${CXX} -O3 -Wall -std=c++17 ${BLADE_CFLAGS} -isystem . player/jammertx.cpp $(JAMMER_SOURCE_OBJ) ${BLADE_LIBS} ${LDFLAGS} -Wl,-rpath,${BLADE_LIBDIR} -o $@

BLADE_CFLAGS=$(shell pkg-config --cflags libbladeRF 2>/dev/null)
BLADE_LIBS=$(shell pkg-config --libs libbladeRF 2>/dev/null || echo "-lbladeRF")

BLADE_LIBDIR=$(shell pkg-config --variable=libdir libbladeRF 2>/dev/null || echo "/usr/local/lib")

bladetx: player/bladetx.cpp player/bladetx_matched.hpp player/matched_code_alignment.h player/rtcm3_nav.o gpssim-lib.o $(GPS_CA_OBJ) $(MATCHED_CODE_SOURCE_OBJ) $(MATCHED_CODE_PLAN_OBJ) $(SHA256_OBJ) gpssim.h
	${CXX} -O3 -Wall -std=c++17 ${BLADE_CFLAGS} -isystem . player/bladetx.cpp player/rtcm3_nav.o gpssim-lib.o $(GPS_CA_OBJ) $(MATCHED_CODE_SOURCE_OBJ) $(MATCHED_CODE_PLAN_OBJ) $(SHA256_OBJ) ${BLADE_LIBS} ${LDFLAGS} -Wl,-rpath,${BLADE_LIBDIR} -o $@

revive_candidates: tools/revive_candidates.cpp player/rtcm3_nav.o player/ubx_receiver.o player/gps_lnav.o gpssim-lib.o $(GPS_CA_OBJ) gpssim.h
	${CXX} -O3 -Wall -std=c++17 -pthread -isystem . tools/revive_candidates.cpp player/rtcm3_nav.o player/ubx_receiver.o player/gps_lnav.o gpssim-lib.o $(GPS_CA_OBJ) ${LDFLAGS} -o $@

tests/test_parse_synth_revive: tests/test_parse_synth_revive.c gpssim.c gpssim.h $(GPS_CA_OBJ)
	${CC} ${CFLAGS} -DGPS_SDR_SIM_LIB -isystem . tests/test_parse_synth_revive.c gpssim.c $(GPS_CA_OBJ) ${LDFLAGS} -o $@

tests/test_revive_transform: tests/test_revive_transform.c gpssim.c gpssim.h $(GPS_CA_OBJ)
	${CC} ${CFLAGS} -DGPS_SDR_SIM_LIB -isystem . tests/test_revive_transform.c gpssim.c $(GPS_CA_OBJ) ${LDFLAGS} -o $@

tests/test_revive_scan: tests/test_revive_scan.c gpssim.c gpssim.h $(GPS_CA_OBJ)
	${CC} ${CFLAGS} -DGPS_SDR_SIM_LIB -isystem . tests/test_revive_scan.c gpssim.c $(GPS_CA_OBJ) ${LDFLAGS} -o $@

tests/test_jammer_source: tests/test_jammer_source.c $(JAMMER_SOURCE_OBJ) tools/jammer_source.h
	${CC} ${CFLAGS} -isystem . tests/test_jammer_source.c $(JAMMER_SOURCE_OBJ) ${LDFLAGS} -o $@

tests/test_gps_ca: tests/test_gps_ca.c $(GPS_CA_OBJ) tools/gps_ca.h
	${CC} ${CFLAGS} -isystem . tests/test_gps_ca.c $(GPS_CA_OBJ) ${LDFLAGS} -o $@

tests/test_matched_code_source: tests/test_matched_code_source.c $(MATCHED_CODE_SOURCE_OBJ) $(GPS_CA_OBJ) tools/matched_code_source.h player/matched_code_alignment.h
	${CC} ${CFLAGS} -isystem . tests/test_matched_code_source.c $(MATCHED_CODE_SOURCE_OBJ) $(GPS_CA_OBJ) ${LDFLAGS} -o $@

tests/test_matched_code_plan: tests/test_matched_code_plan.c $(MATCHED_CODE_PLAN_OBJ) tools/matched_code_plan.h
	${CC} ${CFLAGS} -isystem . tests/test_matched_code_plan.c $(MATCHED_CODE_PLAN_OBJ) ${LDFLAGS} -o $@

tests/test_sha256: tests/test_sha256.c $(SHA256_OBJ) tools/sha256.h
	${CC} ${CFLAGS} -isystem . tests/test_sha256.c $(SHA256_OBJ) ${LDFLAGS} -o $@

tests/test_nav_timing: tests/test_nav_timing.c gpssim-lib.o $(GPS_CA_OBJ) gpssim.h
	${CC} ${CFLAGS} -isystem . tests/test_nav_timing.c gpssim-lib.o $(GPS_CA_OBJ) ${LDFLAGS} -o $@

tests/test_x300_timing: tests/test_x300_timing.cpp tests/fake_x300_radio.hpp player/x300_timing.hpp gpssim.h
	${CXX} ${CXXFLAGS} -pthread -isystem . tests/test_x300_timing.cpp ${UHD_LIBS} ${LDFLAGS} -o $@

test: jammergen matchedgen iqmix tests/test_parse_synth_revive tests/test_revive_transform tests/test_revive_scan tests/test_jammer_source tests/test_gps_ca tests/test_matched_code_source tests/test_matched_code_plan tests/test_sha256 tests/test_nav_timing
	tests/test_parse_synth_revive
	tests/test_revive_transform
	tests/test_revive_scan
	tests/test_jammer_source
	tests/test_gps_ca
	tests/test_matched_code_source
	tests/test_matched_code_plan
	tests/test_sha256
	tests/test_nav_timing
	cd processing && uv run python ../tests/test_cw_dataset.py

test-x300-timing: x300tx tests/test_x300_timing
	tests/test_x300_timing
	python3 tests/test_x300_timing_cli.py

tests/test_ubx_receiver: tests/test_ubx_receiver.cpp player/ubx_receiver.o player/gps_lnav.o player/x300_live_time.hpp player/x300_pps_time.hpp player/x300_timing.hpp gpssim-lib.o $(GPS_CA_OBJ)
	${CXX} ${CXXFLAGS} -pthread -isystem . tests/test_ubx_receiver.cpp player/ubx_receiver.o player/gps_lnav.o gpssim-lib.o $(GPS_CA_OBJ) ${UHD_LIBS} ${LDFLAGS} -o $@

tests/test_x300_live_revive: tests/test_x300_live_revive.cpp tests/fake_f9p_pps.hpp tests/fake_x300_radio.hpp player/x300tx.cpp player/x300_live_time.hpp player/x300_pps_time.hpp player/x300_timing.hpp player/ubx_receiver.hpp player/ubx_receiver.o player/gps_lnav.o gpssim-lib.o $(GPS_CA_OBJ) $(MATCHED_CODE_SOURCE_OBJ) $(MATCHED_CODE_PLAN_OBJ) $(SHA256_OBJ)
	${CXX} ${CXXFLAGS} -pthread -isystem . tests/test_x300_live_revive.cpp player/ubx_receiver.o player/gps_lnav.o gpssim-lib.o $(GPS_CA_OBJ) $(MATCHED_CODE_SOURCE_OBJ) $(MATCHED_CODE_PLAN_OBJ) $(SHA256_OBJ) ${UHD_LIBS} ${LDFLAGS} -o $@

tests/test_x300_pps: tests/test_x300_pps.cpp tests/fake_f9p_pps.hpp player/x300_pps_time.hpp player/x300_live_time.hpp player/x300_timing.hpp player/ubx_receiver.o player/gps_lnav.o gpssim-lib.o $(GPS_CA_OBJ)
	${CXX} ${CXXFLAGS} -pthread -isystem . tests/test_x300_pps.cpp player/ubx_receiver.o player/gps_lnav.o gpssim-lib.o $(GPS_CA_OBJ) ${UHD_LIBS} ${LDFLAGS} -o $@

test-ubx: x300tx tests/test_ubx_receiver tests/test_x300_live_revive tests/test_x300_pps
	tests/test_x300_pps
	tests/test_ubx_receiver
	tests/test_x300_live_revive
	python3 tests/test_ubx_cli.py

test-x300tx-matched: x300tx matchedgen
	python3 tests/test_x300tx_matched_cli.py

test-mixed-gps-timing:
	cd processing && uv run python ../tests/test_mixed_gps_timing.py

test-bladetx-matched: bladetx matchedgen
	python3 tests/test_bladetx_matched_cli.py

tx: tx_samples_from_file.cpp
	${CXX} ${CXXFLAGS} $< ${UHD_LIBS} ${BOOST_LIBS} ${LDFLAGS} -o $@

.user-motion-size: .FORCE
	@if [ -f .user-motion-size ]; then \
		if [ "`cat .user-motion-size`" != "$(USER_MOTION_SIZE)" ]; then \
			echo "Updating .user-motion-size"; \
			echo "$(USER_MOTION_SIZE)" >| .user-motion-size; \
		fi; \
	else \
		echo "$(USER_MOTION_SIZE)" > .user-motion-size; \
	fi;

clean:
	rm -f tests/test_x300_pps tests/test_x300_live_revive
	rm -f tests/test_ubx_receiver player/ubx_receiver.o player/gps_lnav.o
	rm -f tests/test_x300_timing tests/test_nav_timing
	rm -f gpssim.o gpssim-lib.o player/rtcm3_nav.o tools/jammer_source.o tools/gps_ca.o tools/matched_code_source.o tools/matched_code_plan.o tools/sha256.o gps-sdr-sim jammergen matchedgen iqmix jammertx x300tx bladetx revive_candidates tests/test_parse_synth_revive tests/test_revive_transform tests/test_revive_scan tests/test_jammer_source tests/test_gps_ca tests/test_matched_code_source tests/test_matched_code_plan tests/test_sha256 *.bin .user-motion-size

# Documentation site (needs uv). ZENSICAL is pinned because it is pre-1.0.
ZENSICAL=uvx zensical@0.1.8
# Bookerly and Berkeley Mono are proprietary: they are copied from FONT_DIR, never committed.
FONT_DIR?=$(HOME)/Library/Fonts
.PHONY: docs docs-build docs-web docs-check docs-fonts
docs: docs-fonts
	$(ZENSICAL) serve --open

docs-build: docs-fonts
	$(ZENSICAL) build --clean

# The published site: open fonts from docs/webfonts, and never the proprietary ones.
docs-web:
	$(ZENSICAL) build --clean --strict
	rm -rf site/fonts
	mv site/stylesheets/fonts-web.css site/stylesheets/fonts.css

# Needs node, bash and nu. Runs every docs command against stubs, never for real.
docs-check:
	node tests/check_docs_shells.mjs

docs-fonts:
	@mkdir -p docs/fonts
	@for f in "Bookerly:Bookerly" "Bookerly Italic:Bookerly-Italic" "Bookerly Bold:Bookerly-Bold" "Bookerly Bold Italic:Bookerly-BoldItalic" "Berkeley Mono Medium:BerkeleyMono-Medium" "Berkeley Mono Medium Oblique:BerkeleyMono-MediumOblique" "Berkeley Mono Bold:BerkeleyMono-Bold" "Berkeley Mono Bold Oblique:BerkeleyMono-BoldOblique"; do \
		src="$(FONT_DIR)/$${f%%:*}.ttf"; dst="docs/fonts/$${f##*:}.ttf"; \
		if [ -f "$$dst" ]; then continue; \
		elif [ -f "$$src" ]; then cp "$$src" "$$dst"; \
		else echo "docs-fonts: $$src not found, using a fallback font"; fi; \
	done

time: gps-sdr-sim
	time ./gps-sdr-sim -e brdc3540.14n -u circle.csv -b 1
	time ./gps-sdr-sim -e brdc3540.14n -u circle.csv -b 8
	time ./gps-sdr-sim -e brdc3540.14n -u circle.csv -b 16

.FORCE:

YEAR?=$(shell date +"%Y")
Y=$(patsubst 20%,%,$(YEAR))
%.$(Y)n:
	wget -q ftp://cddis.gsfc.nasa.gov/gnss/data/daily/$(YEAR)/brdc/$@.Z -O $@.Z
	uncompress $@.Z
