from quantlens import main


def test_cli_greeting(capsys):
    main()
    assert capsys.readouterr().out == "Hello from quantlens!\n"
