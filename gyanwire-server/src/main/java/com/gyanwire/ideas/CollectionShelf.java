package com.gyanwire.ideas;

/** Words on a collection card. One line, from how far the story has gone. */
public final class CollectionShelf {

    private CollectionShelf() {
    }

    /** kept | ideas | plan */
    public static String stage(int ideas, int plans) {
        if (plans > 0) {
            return "plan";
        }
        if (ideas > 0) {
            return "ideas";
        }
        return "kept";
    }

    public static String line(int ideas, int plans, int done, int total) {
        if (plans > 0) {
            if (total > 0 && done >= total) {
                return "Finished";
            }
            if (total > 0 && done > 0) {
                return done + " of " + total + " done";
            }
            return "Plan ready";
        }
        if (ideas == 1) {
            return "1 idea";
        }
        if (ideas > 1) {
            return ideas + " ideas";
        }
        return "Story only";
    }
}
