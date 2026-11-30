// Command analyze-isolated runs only inside the local analyzer image. The
// controller copies source into /work and supplies its existing isolation profile.
package main

import (
	"context"
	"fmt"
	"os"

	"github.com/JakeConal/leetkob/backend/internal/checker/hardrule"
)

func main() {
	ctx := context.Background()
	args, err := hardrule.CompilerArgs(ctx)
	if err == nil {
		var raw []byte
		raw, err = hardrule.RunAnalyzer(ctx, "/usr/local/bin/parser-launcher", "/work/main.cpp", args)
		if err == nil {
			_, err = os.Stdout.Write(raw)
		}
	}
	if err != nil {
		fmt.Fprintf(os.Stderr, "isolated analysis failed: %v\n", err)
		os.Exit(1)
	}
}
