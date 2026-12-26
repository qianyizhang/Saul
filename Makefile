.DEFAULT_GOAL := help
.PHONY: help install ss check-web check-native

# In a combined run, check-native already verifies all web and Swift design outputs.
# Standalone web runs (including Linux) still require the portable design checks.
shared_check := $(if $(filter check-native,$(MAKECMDGOALS)),check:shared:code,check:shared)

# pnpm closes make's jobserver descriptors. Keep nested make invocations serial.
check-web:
	MAKEFLAGS= pnpm $(shared_check) && MAKEFLAGS= pnpm check:saul

check-native:
	MAKEFLAGS= pnpm check:ez

APP ?= all
SURFACE ?= all
export APP SURFACE PROMOTE EXTENSION_ID EXTENSION_DIR UPDATE DRY_RUN

help:
	@printf '%s\n' 'make install [APP=all|saul|ez] [DRY_RUN=1]' '  Saul update: EXTENSION_DIR=… EXTENSION_ID=… UPDATE=1' 'make ss [APP=all|saul|ez] [SURFACE=…] [PROMOTE=1]' '  List surfaces: make ss SURFACE=list' '  Open UI Review: make ss SURFACE=view'

# Keep the recursive recipe separate so make -n never runs the Node installer.
ifeq ($(APP)$(filter 1,$(DRY_RUN)),ez)
install:
	$(MAKE) -C apps/ez install
else
install:
	@case "$$APP" in \
	  all) components=extension,ez ;; \
	  saul) components=extension ;; \
	  ez) components=ez ;; \
	  *) printf '%s\n' 'APP must be all, saul, or ez.' >&2; exit 2 ;; \
	esac; \
	set --; \
	if [ "$$APP" != ez ]; then \
	  if [ -n "$$EXTENSION_ID" ]; then components="$$components,chatgpt"; set -- "$$@" --extension-id "$$EXTENSION_ID"; fi; \
	  if [ -n "$$EXTENSION_DIR" ]; then set -- "$$@" --extension-dir "$$EXTENSION_DIR"; fi; \
	  if [ "$$UPDATE" = 1 ]; then set -- "$$@" --update-extension; fi; \
	fi; \
	if [ "$$DRY_RUN" = 1 ]; then set -- "$$@" --dry-run; fi; \
	node scripts/setup.mts --components "$$components" "$$@"
endif

ss:
	@node scripts/screenshot-review.mts "$$APP" "$$SURFACE"
