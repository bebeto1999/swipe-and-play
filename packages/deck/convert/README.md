# The converter (v2.0 step 13, `e2conv0`)

Empty on purpose until step 13. It will turn every v1 game JSON (`@sap/templates` `GameSchema`) into a
JSON v2 deck (`@sap/deck` `DeckSchema`) under the SAME game id, one function per template, and replay
recorded runs on both runtimes to diff the outcomes. What each template becomes is fixed in
`docs/engine-v2/README.md` ("What the converter does per template"); nothing here may import
`@sap/templates` into the deck package's own exports (the converter is a separate entry, step 13 decides
whether it is `@sap/deck/convert` or a tool).
