architecture and data flow (section 6)

Explain, with the diagram docs/architecture.png and a table, how the parts connect. Use the real files of your project. Show both layouts: running from source, and the installed system. The notes must show:

what comes from the legacy system (which exported files and company files, read only) and what is new;
where the AI is called, what is sent to it and how the answer is checked against the data;
Scenario 1: the path from the files to one answer, step by step, with the file that does each step;
Scenario 2: the path of one submission, from the supplier's page through the server, the database, the approval and the procurement answer, with the file that does each step; the endpoints the page may call and who may call each; and how the legacy system would stay in step without your system writing to its database (the export file for SAP);
the protection points: where the key lives and that it never reaches the browser, how supplier text is kept from changing the AI's behaviour, how access is limited, and where the settings file is read.
If you change an endpoint, a port or a permission, update this file in the same pull request.