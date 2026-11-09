// Schritt 4a: Ein Eintrag je Fahrzeug im Suchraum der Rückrufsuche (Liste steht in src/gemeinsam/referenzfall.ts).
return SUCHFAHRZEUGE.map((f) => ({ json: { make: f.make, model: f.model, modelYear: f.modelYear } }));
